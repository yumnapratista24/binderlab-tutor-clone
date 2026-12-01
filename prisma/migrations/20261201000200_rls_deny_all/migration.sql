ALTER TABLE "public"."bots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."agent_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."agent_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."students" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."class_tutors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tutor_assessments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tutor_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tutor_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."tutor_observer_reads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."llm_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."llm_calls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."admin_sessions" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY;
  END IF;
END $$;
