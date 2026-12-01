CREATE INDEX "agent_messages_pending_assistant_idx" ON "agent_messages"("created_at") WHERE "role" = 'ASSISTANT' AND "status" = 'PENDING';

CREATE UNIQUE INDEX "llm_profiles_one_active" ON "llm_profiles"((true)) WHERE "is_active";
