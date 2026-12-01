import prisma from "@/lib/prisma";

/**
 * The response diff of a PUT /class-tutors reconciliation.
 *
 * Identity-on-submission: the PUT no longer touches `tutor_access`, so the
 * per-member arrays (`granted`/`revoked`/`unchanged`/`unknownUsers`) are always
 * empty from that route — they are kept only to preserve the frozen snake_case
 * response shape. `classesServedByThisBot` remains populated.
 */
export interface TutorReconcileDiff {
  /** Access newly granted (new rows + reactivated rows), as AuthUser ids. */
  granted: string[];
  /** Access revoked (no longer enrolled), as AuthUser ids. */
  revoked: string[];
  /** Members already active — untouched, as AuthUser ids. */
  unchanged: string[];
  /** Member ids that did not resolve to an AuthUser. */
  unknownUsers: string[];
  /** external_class_id of every class this bot still actively tutors. */
  classesServedByThisBot: string[];
  archivedRefused: boolean;
}

export interface TutorClassItem {
  botId: string;
  externalClassId: string;
  classLabel: string;
  /**
   * The tutor bot's identity, joined so the client can render ONE tutor agent
   * (name/avatar) with its classes as a subtitle — a student never owns the bot,
   * so this is the only place its display identity reaches them.
   */
  botName: string;
  botUsername: string;
  botAvatar: string | null;
}

export class ClassTutorRepository {
  /**
   * Upsert the class tutor to ACTIVE (bot ↔ external class, label, status).
   *
   * Identity-on-submission (2026-09): this NO LONGER reconciles `tutor_access`
   * from a member roster. Access is granted at handoff (`grantAccess`), so a
   * `members: []` PUT can no longer revoke anyone. The transaction only
   * upserts/reactivates the assignment and reports the classes this bot serves;
   * the per-member diff arrays are returned empty (frozen response shape).
   */
  static async reconcileClassTutor(input: {
    botId: string;
    externalClassId: string;
    classLabel: string;
    campusRef?: string;
    teacherName?: string;
    courseName?: string;
    refuseArchived?: boolean;
  }): Promise<TutorReconcileDiff> {
    return prisma.$transaction(async (tx) => {
      if (input.refuseArchived) {
        const existing = await tx.classTutor.findUnique({
          where: { externalClassId: input.externalClassId },
          select: { status: true },
        });
        if (existing && existing.status === "archived") {
          return {
            granted: [],
            revoked: [],
            unchanged: [],
            unknownUsers: [],
            classesServedByThisBot: [],
            archivedRefused: true,
          };
        }
      }

      // `update` sets botId too: an active PUT addressed at bot B for a class
      // currently tutored by bot A TRANSFERS the assignment to B. This silent
      // reassignment is intentional — Binderlab is authoritative and a class has
      // exactly one tutor (externalClassId is unique). The archive path
      // deliberately does NOT reassign; only an explicit active assignment does.
      await tx.classTutor.upsert({
        where: { externalClassId: input.externalClassId },
        create: {
          externalClassId: input.externalClassId,
          botId: input.botId,
          classLabel: input.classLabel,
          status: "active",
          campusRef: input.campusRef,
          teacherName: input.teacherName,
          courseName: input.courseName,
        },
        update: {
          botId: input.botId,
          classLabel: input.classLabel,
          status: "active",
          campusRef: input.campusRef,
          teacherName: input.teacherName,
          courseName: input.courseName,
        },
      });

      const served = await tx.classTutor.findMany({
        where: { botId: input.botId, status: "active" },
        select: { externalClassId: true },
      });

      return {
        granted: [],
        revoked: [],
        unchanged: [],
        unknownUsers: [],
        classesServedByThisBot: served.map((c) => c.externalClassId),
        archivedRefused: false,
      };
    });
  }

  static async upsertAssessment(input: {
    classTutorId: string;
    externalAssessmentId: string;
    label: string;
    publishedAt?: Date;
  }): Promise<string> {
    const row = await prisma.tutorAssessment.upsert({
      where: {
        classTutorId_externalAssessmentId: {
          classTutorId: input.classTutorId,
          externalAssessmentId: input.externalAssessmentId,
        },
      },
      create: {
        classTutorId: input.classTutorId,
        externalAssessmentId: input.externalAssessmentId,
        label: input.label,
        publishedAt: input.publishedAt,
      },
      update: {
        label: input.label,
        publishedAt: input.publishedAt,
      },
      select: { id: true },
    });
    return row.id;
  }

  /** The class tutor for a binderlab class, or null. */
  static async findByExternalClassId(externalClassId: string) {
    return prisma.classTutor.findUnique({ where: { externalClassId } });
  }

  /**
   * Archive the class tutor addressed by this bot (status = "archived"). Access
   * rows are NOT deleted — the archived status alone gates every student off, and
   * a re-assign reactivates them.
   *
   * Only the ADDRESSED bot's own assignment is touched — unlike the active
   * reconcile path, archiving never reassigns `bot_id`. So:
   *   - no row for the class      → no-op (`archived:false, mismatch:false`); no
   *                                 stub is fabricated (cleaner than persisting an
   *                                 archived row for a class we were never assigned).
   *   - row owned by another bot  → refused (`mismatch:true`); we must not archive
   *                                 that bot's live assignment out from under it.
   *   - row owned by this bot     → archived (`archived:true`).
   * Returns the classes this bot still actively tutors.
   */
  static async archiveByExternalClassId(input: {
    botId: string;
    externalClassId: string;
  }): Promise<{ archived: boolean; mismatch: boolean; classesServedByThisBot: string[] }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.classTutor.findUnique({
        where: { externalClassId: input.externalClassId },
        select: { botId: true },
      });

      let archived = false;
      let mismatch = false;
      if (!existing) {
        // Never assigned here — nothing to archive.
      } else if (existing.botId !== input.botId) {
        // Addressed at the wrong bot; leave the other bot's assignment alone.
        mismatch = true;
      } else {
        await tx.classTutor.update({
          where: { externalClassId: input.externalClassId },
          data: { status: "archived" },
        });
        archived = true;
      }

      const served = await tx.classTutor.findMany({
        where: { botId: input.botId, status: "active" },
        select: { externalClassId: true },
      });
      return {
        archived,
        mismatch,
        classesServedByThisBot: served.map((c) => c.externalClassId),
      };
    });
  }

  static async findById(id: string) {
    return prisma.classTutor.findUnique({ where: { id } });
  }

  static async listTutorsForStudent(studentId: string): Promise<TutorClassItem[]> {
    const rows = await prisma.classTutor.findMany({
      where: { tutorConversations: { some: { conversation: { ownerId: studentId } } } },
      select: {
        botId: true,
        externalClassId: true,
        classLabel: true,
        bot: { select: { name: true, username: true, avatar: true } },
      },
      orderBy: { assignedAt: "asc" },
    });
    return rows.map((r) => ({
      botId: r.botId,
      externalClassId: r.externalClassId,
      classLabel: r.classLabel,
      botName: r.bot.name,
      botUsername: r.bot.username,
      botAvatar: r.bot.avatar,
    }));
  }
}

export default ClassTutorRepository;
