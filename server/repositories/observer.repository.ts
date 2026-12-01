import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'

export const ADMIN_READER_ID = 'admin'
export const LEGACY_GROUP_KEY_PREFIX = 'legacy:'

export interface AssessmentRailItem {
  groupKey: string
  isLegacy: boolean
  label: string | null
  sortAt: Date | null
  unread: number
}

export interface ObservedStudentItem {
  studentId: string
  studentName: string
  conversationId: string
  tutorStatus: string
  sortAt: Date
  unread: number
}

export interface ObservedClassItem {
  classTutorId: string
  externalClassId: string
  classLabel: string
  classStatus: string
  botId: string
  botName: string
  botUsername: string
  botAvatar: string | null
  teacherName: string | null
  courseName: string | null
  unread: number
}

interface RailRow {
  group_key: string
  label: string | null
  rail_sort_at: Date | null
  unread: number
}

interface StudentRow {
  student_id: string
  student_name: string
  conversation_id: string
  tutor_status: string
  sort_at: Date
  unread: number
}

interface ClassRow {
  class_tutor_id: string
  external_class_id: string
  class_label: string
  class_status: string
  bot_id: string
  bot_name: string
  bot_username: string
  bot_avatar: string | null
  teacher_name: string | null
  course_name: string | null
  unread: number
}

function threads(classTutorId: string | Prisma.Sql): Prisma.Sql {
  const groupKey = Prisma.sql`COALESCE(ta.external_assessment_id, 'legacy:' || COALESCE(ac.title, ''))`
  return Prisma.sql`
    SELECT DISTINCT ON (${groupKey}, s.id)
      ${groupKey}                                 AS group_key,
      COALESCE(ta.label, ac.title)                AS label,
      ta.published_at                             AS published_at,
      tc.created_at                               AS thread_created_at,
      s.id                                        AS student_id,
      COALESCE(s.display_name, s.id)              AS student_name,
      ac.id                                       AS conversation_id,
      tc.status                                   AS tutor_status,
      COALESCE(ac.last_message_at, tc.created_at) AS sort_at,
      COALESCE(u.unread, 0)::int                  AS unread
    FROM tutor_conversations tc
    LEFT JOIN tutor_assessments ta ON ta.id = tc.tutor_assessment_id
    JOIN agent_conversations ac ON ac.id = tc.conversation_id
    JOIN students s ON s.id = ac.owner_id
    LEFT JOIN tutor_observer_reads tor
      ON  tor.auth_user_id    = ${ADMIN_READER_ID}
      AND tor.conversation_id = ac.id
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS unread
      FROM agent_messages am
      WHERE am.conversation_id = ac.id
        AND am.role           IN ('USER', 'ASSISTANT')
        AND am.status          = 'COMPLETE'
        AND (tor.last_read_at IS NULL OR am.created_at > tor.last_read_at)
    ) u ON TRUE
    WHERE tc.class_tutor_id = ${classTutorId}
      AND tc.status        <> 'superseded'
    ORDER BY ${groupKey}, s.id, tc.created_at DESC, ac.id DESC
  `
}

export class ObserverRepository {
  static async classExists(classTutorId: string): Promise<boolean> {
    const row = await prisma.classTutor.findUnique({ where: { id: classTutorId }, select: { id: true } })
    return row !== null
  }

  static async conversationIsTutor(conversationId: string): Promise<boolean> {
    const row = await prisma.tutorConversation.findUnique({
      where: { conversationId },
      select: { id: true }
    })
    return row !== null
  }

  static async markRead(conversationId: string): Promise<Date | null> {
    if (!(await this.conversationIsTutor(conversationId))) return null
    const lastReadAt = new Date()
    await prisma.tutorObserverRead.upsert({
      where: { authUserId_conversationId: { authUserId: ADMIN_READER_ID, conversationId } },
      create: { authUserId: ADMIN_READER_ID, conversationId, lastReadAt },
      update: { lastReadAt }
    })
    return lastReadAt
  }

  static async listAssessmentRail(classTutorId: string): Promise<AssessmentRailItem[]> {
    const rows = await prisma.$queryRaw<RailRow[]>(Prisma.sql`
      SELECT
        t.group_key                                             AS group_key,
        NULLIF(MIN(t.label), '')                                AS label,
        COALESCE(MIN(t.published_at), MIN(t.thread_created_at)) AS rail_sort_at,
        COALESCE(SUM(t.unread), 0)::int                         AS unread
      FROM (${threads(classTutorId)}) t
      GROUP BY t.group_key
      ORDER BY rail_sort_at DESC
    `)
    return rows.map((r) => ({
      groupKey: r.group_key,
      isLegacy: r.group_key.startsWith(LEGACY_GROUP_KEY_PREFIX),
      label: r.label,
      sortAt: r.rail_sort_at,
      unread: r.unread
    }))
  }

  static async listStudentsForAssessment(
    classTutorId: string,
    groupKey: string
  ): Promise<ObservedStudentItem[]> {
    const rows = await prisma.$queryRaw<StudentRow[]>(Prisma.sql`
      SELECT t.student_id, t.student_name, t.conversation_id, t.tutor_status, t.sort_at, t.unread
      FROM (${threads(classTutorId)}) t
      WHERE t.group_key = ${groupKey}
      ORDER BY (t.unread > 0) DESC, LOWER(t.student_name) ASC, t.student_id ASC
    `)
    return rows.map((r) => ({
      studentId: r.student_id,
      studentName: r.student_name,
      conversationId: r.conversation_id,
      tutorStatus: r.tutor_status,
      sortAt: r.sort_at,
      unread: r.unread
    }))
  }

  static async listClasses(): Promise<ObservedClassItem[]> {
    const rows = await prisma.$queryRaw<ClassRow[]>(Prisma.sql`
      SELECT
        ct.id                    AS class_tutor_id,
        ct.external_class_id     AS external_class_id,
        ct.class_label           AS class_label,
        ct.status                AS class_status,
        b.id                     AS bot_id,
        b.name                   AS bot_name,
        b.username               AS bot_username,
        b.avatar                 AS bot_avatar,
        ct.teacher_name          AS teacher_name,
        ct.course_name           AS course_name,
        COALESCE(cu.unread, 0)::int AS unread
      FROM class_tutors ct
      JOIN bots b ON b.id = ct.bot_id
      LEFT JOIN LATERAL (
        SELECT SUM(t.unread) AS unread
        FROM (${threads(Prisma.sql`ct.id`)}) t
      ) cu ON TRUE
      ORDER BY ct.assigned_at DESC, ct.id DESC
    `)
    return rows.map((r) => ({
      classTutorId: r.class_tutor_id,
      externalClassId: r.external_class_id,
      classLabel: r.class_label,
      classStatus: r.class_status,
      botId: r.bot_id,
      botName: r.bot_name,
      botUsername: r.bot_username,
      botAvatar: r.bot_avatar,
      teacherName: r.teacher_name,
      courseName: r.course_name,
      unread: r.unread
    }))
  }
}
