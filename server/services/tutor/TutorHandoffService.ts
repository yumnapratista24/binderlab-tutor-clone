import type { Bot } from "@prisma/client";
import { env } from "@/lib/env";
import { integrationError } from "@/lib/http/errors";
import { logger } from "@/lib/logger";
import { ClassTutorRepository } from "@/repositories/classTutor.repository";
import { StudentRepository } from "@/repositories/student.repository";
import { TutorConversationRepository } from "@/repositories/tutorConversation.repository";
import {
  composeTutorOpening,
  flattenTopicsToGaps,
  initTutorConversationState,
  type HandoffTopic,
} from "@/lib/tutor/tutorConversationState";
import { tutorUrl } from "@/utils/auth/token";

const MAX_OBSERVERS = 5000;

export interface HandoffResponse {
  status: 200 | 201;
  body: {
    conversation_id: string;
    opening_message_id: string | null;
    created: boolean;
    notified: boolean;
    tutor_url: string;
  };
}

function readString(obj: unknown, key: string): string | undefined {
  if (typeof obj !== "object" || obj === null) return undefined;
  const v = (obj as Record<string, unknown>)[key];
  return typeof v === "string" ? v : undefined;
}

function readField(obj: unknown, key: string): unknown {
  if (typeof obj !== "object" || obj === null) return undefined;
  return (obj as Record<string, unknown>)[key];
}

function readNonEmptyString(obj: unknown, key: string): string | undefined {
  const v = readString(obj, key);
  return v && v.trim() ? v : undefined;
}

function readDate(obj: unknown, key: string): Date | undefined {
  const raw = readString(obj, key);
  if (!raw) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function observersShape(obj: unknown): "absent" | "valid" | "invalid" {
  const v = readField(obj, "observers");
  if (v === undefined) return "absent";
  if (!Array.isArray(v) || v.length > MAX_OBSERVERS || !v.every((id) => typeof id === "string" && id.length > 0)) {
    return "invalid";
  }
  return "valid";
}

export class TutorHandoffService {
  static async receive(bot: Bot, body: unknown): Promise<HandoffResponse> {
    const botIdField = readString(body, "bot_id");
    const ownerId = readString(body, "owner_id");
    const externalClassId = readString(body, "external_class_id");
    const title = readString(body, "title");

    const session = readField(body, "session");
    const sessionRef = readString(session, "session_ref");
    const topicsField = readField(session, "topics");
    const topicsRaw = Array.isArray(topicsField) ? (topicsField as HandoffTopic[]) : null;
    const closeLoopQVerification = readField(session, "close_loop_q_verification") !== false;

    const campusRef = readNonEmptyString(body, "campus_ref");
    const teacherName = readNonEmptyString(body, "teacher_name");
    const courseName = readNonEmptyString(body, "course_name");
    const assessment = readField(body, "assessment");
    const externalAssessmentId = readNonEmptyString(assessment, "id");
    const assessmentLabel = readNonEmptyString(assessment, "title");
    const assessmentPublishedAt = readDate(assessment, "published_at");

    const openingMessage = readField(body, "opening_message");
    const openingContentRaw = readString(openingMessage, "content");
    const reportCardMetadata = readField(openingMessage, "metadata") ?? undefined;

    if (!ownerId) throw integrationError(400, "owner_id is required", "MISSING_OWNER_ID");
    if (!externalClassId) {
      throw integrationError(400, "external_class_id is required", "MISSING_EXTERNAL_CLASS_ID");
    }
    if (!sessionRef) throw integrationError(400, "session.session_ref is required", "MISSING_SESSION_REF");
    if (!topicsRaw) throw integrationError(400, "session.topics must be an array", "MISSING_TOPICS");
    if (botIdField && botIdField !== bot.id) {
      throw integrationError(400, "bot_id does not match X-Bot-ID", "BOT_ID_MISMATCH");
    }

    const existing = await TutorConversationRepository.findBySessionRef(sessionRef);
    if (existing) {
      const openingMessageId = await TutorConversationRepository.findOpeningMessageId(existing.conversationId);
      return {
        status: 200,
        body: {
          conversation_id: existing.conversationId,
          opening_message_id: openingMessageId,
          created: false,
          notified: false,
          tutor_url: tutorUrl(existing.conversationId, existing.tokenVersion),
        },
      };
    }

    const openingAssessmentMeta = readField(reportCardMetadata, "assessment");
    const classLabel =
      readNonEmptyString(body, "class_label") ??
      readNonEmptyString(openingAssessmentMeta, "class_label") ??
      title ??
      "Kelas";
    const reconcile = await ClassTutorRepository.reconcileClassTutor({
      botId: bot.id,
      externalClassId,
      classLabel,
      campusRef,
      teacherName,
      courseName,
      refuseArchived: true,
    });
    if (reconcile.archivedRefused) {
      throw integrationError(409, "Class tutor is archived", "CLASS_TUTOR_ARCHIVED");
    }
    const classTutor = await ClassTutorRepository.findByExternalClassId(externalClassId);
    if (!classTutor) {
      throw integrationError(500, "Failed to provision class tutor", "CLASS_TUTOR_PROVISION_FAILED");
    }

    const observers = observersShape(body);
    if (observers !== "absent" || readField(body, "teacher_binder_user_id") !== undefined) {
      logger.info("binderlab.handoff.observers_ignored", { botId: bot.id, classTutorId: classTutor.id, observers });
    }

    const owner = await StudentRepository.resolveHandoffOwner(ownerId);

    const tutorAssessmentId = externalAssessmentId
      ? await ClassTutorRepository.upsertAssessment({
          classTutorId: classTutor.id,
          externalAssessmentId,
          label: assessmentLabel ?? title ?? classTutor.classLabel,
          publishedAt: assessmentPublishedAt,
        })
      : undefined;

    const gaps = flattenTopicsToGaps(topicsRaw);
    const threadState = initTutorConversationState(gaps, {
      closeLoopQVerification,
      challengeEnabled: env().tutorChallengeEnabled,
    });
    const openingContent =
      openingContentRaw && openingContentRaw.trim()
        ? openingContentRaw
        : composeTutorOpening({
            classLabel: classTutor.classLabel,
            assessmentTitle: title,
            gapCount: gaps.length,
          });

    const handoff = await TutorConversationRepository.createHandoff({
      botId: bot.id,
      classTutorId: classTutor.id,
      ownerId: owner,
      title: title && title.trim() ? title : `Tutor: ${classTutor.classLabel}`,
      openingContent,
      reportCardMetadata,
      sessionRef,
      threadState,
      tutorAssessmentId,
    });

    return {
      status: handoff.created ? 201 : 200,
      body: {
        conversation_id: handoff.conversationId,
        opening_message_id: handoff.openingMessageId,
        created: handoff.created,
        notified: handoff.created,
        tutor_url: tutorUrl(handoff.conversationId, handoff.tokenVersion),
      },
    };
  }
}

export default TutorHandoffService;
