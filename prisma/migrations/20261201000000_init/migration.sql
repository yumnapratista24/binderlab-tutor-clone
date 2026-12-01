-- CreateEnum
CREATE TYPE "BotKind" AS ENUM ('AI_AGENT');

-- CreateEnum
CREATE TYPE "AgentMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AgentMessageStatus" AS ENUM ('COMPLETE', 'PENDING', 'FAILED');

-- CreateEnum
CREATE TYPE "AgentConversationPurpose" AS ENUM ('CHAT');

-- CreateEnum
CREATE TYPE "LlmCallRole" AS ENUM ('REPLY', 'JUDGE', 'VERIFY');

-- CreateTable
CREATE TABLE "bots" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "avatar" TEXT,
    "description" TEXT,
    "system_prompt" TEXT,
    "kind" "BotKind" NOT NULL DEFAULT 'AI_AGENT',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_conversations" (
    "id" TEXT NOT NULL,
    "bot_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "title" TEXT,
    "last_message_at" TIMESTAMPTZ(6),
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "last_read_at" TIMESTAMP(3),
    "purpose" "AgentConversationPurpose" NOT NULL DEFAULT 'CHAT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "agent_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "role" "AgentMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "ciphertext" TEXT,
    "encryption_data" JSONB,
    "status" "AgentMessageStatus" NOT NULL DEFAULT 'COMPLETE',
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "auth_user_id" UUID,
    "display_name" TEXT,
    "claimed_at" TIMESTAMPTZ(6),
    "merged_into_id" TEXT,
    "first_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_tutors" (
    "id" TEXT NOT NULL,
    "external_class_id" TEXT NOT NULL,
    "bot_id" TEXT NOT NULL,
    "class_label" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "campus_ref" TEXT,
    "teacher_name" TEXT,
    "course_name" TEXT,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "class_tutors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_assessments" (
    "id" TEXT NOT NULL,
    "class_tutor_id" TEXT NOT NULL,
    "external_assessment_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "tutor_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_conversations" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "class_tutor_id" TEXT NOT NULL,
    "session_ref" TEXT,
    "gaps" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "tutor_assessment_id" TEXT,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "tutor_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_events" (
    "id" TEXT NOT NULL,
    "tutor_conversation_id" TEXT NOT NULL,
    "gap_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tutor_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tutor_observer_reads" (
    "auth_user_id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "last_read_at" TIMESTAMPTZ(6),

    CONSTRAINT "tutor_observer_reads_pkey" PRIMARY KEY ("auth_user_id","conversation_id")
);

-- CreateTable
CREATE TABLE "llm_profiles" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "reply_model" TEXT NOT NULL,
    "reply_reasoning_effort" TEXT,
    "judge_model" TEXT,
    "verify_model" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "llm_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "llm_calls" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "message_id" TEXT,
    "role" "LlmCallRole" NOT NULL,
    "model" TEXT NOT NULL,
    "upstream_provider" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "cached_input_tokens" INTEGER,
    "reasoning_tokens" INTEGER,
    "cost_usd" DECIMAL(12,6),
    "latency_ms" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "llm_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" TEXT NOT NULL,
    "csrf_token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bots_username_key" ON "bots"("username");

-- CreateIndex
CREATE INDEX "agent_conversations_bot_id_owner_id_idx" ON "agent_conversations"("bot_id", "owner_id");

-- CreateIndex
CREATE INDEX "agent_conversations_owner_id_last_message_at_idx" ON "agent_conversations"("owner_id", "last_message_at" DESC);

-- CreateIndex
CREATE INDEX "agent_messages_conversation_id_created_at_idx" ON "agent_messages"("conversation_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "students_email_key" ON "students"("email");

-- CreateIndex
CREATE UNIQUE INDEX "students_auth_user_id_key" ON "students"("auth_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "class_tutors_external_class_id_key" ON "class_tutors"("external_class_id");

-- CreateIndex
CREATE INDEX "class_tutors_bot_id_status_idx" ON "class_tutors"("bot_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_assessments_class_tutor_id_external_assessment_id_key" ON "tutor_assessments"("class_tutor_id", "external_assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_conversations_conversation_id_key" ON "tutor_conversations"("conversation_id");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_conversations_session_ref_key" ON "tutor_conversations"("session_ref");

-- CreateIndex
CREATE INDEX "tutor_conversations_class_tutor_id_idx" ON "tutor_conversations"("class_tutor_id");

-- CreateIndex
CREATE INDEX "tutor_events_tutor_conversation_id_occurred_at_idx" ON "tutor_events"("tutor_conversation_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "tutor_events_tutor_conversation_id_gap_id_seq_key" ON "tutor_events"("tutor_conversation_id", "gap_id", "seq");

-- CreateIndex
CREATE INDEX "llm_calls_conversation_id_created_at_idx" ON "llm_calls"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "llm_calls_created_at_idx" ON "llm_calls"("created_at");

-- AddForeignKey
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_conversations" ADD CONSTRAINT "agent_conversations_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_messages" ADD CONSTRAINT "agent_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_tutors" ADD CONSTRAINT "class_tutors_bot_id_fkey" FOREIGN KEY ("bot_id") REFERENCES "bots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_assessments" ADD CONSTRAINT "tutor_assessments_class_tutor_id_fkey" FOREIGN KEY ("class_tutor_id") REFERENCES "class_tutors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_class_tutor_id_fkey" FOREIGN KEY ("class_tutor_id") REFERENCES "class_tutors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_conversations" ADD CONSTRAINT "tutor_conversations_tutor_assessment_id_fkey" FOREIGN KEY ("tutor_assessment_id") REFERENCES "tutor_assessments"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_events" ADD CONSTRAINT "tutor_events_tutor_conversation_id_fkey" FOREIGN KEY ("tutor_conversation_id") REFERENCES "tutor_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutor_observer_reads" ADD CONSTRAINT "tutor_observer_reads_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "agent_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

