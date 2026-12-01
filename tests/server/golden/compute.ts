import fixtureHandoff from '../../fixtures/binderlab/topic-handoff.json'

type Any = any

export interface TutorModules {
  policy: Any
  promptTier: Any
  conversationState: Any
  verification: Any
  nextTopic: Any
  judge: Any
  verbatim: Any
  turn: Any
}

export interface DmConstants {
  REPLY_FORMATTING_LINE: string
  PLATFORM_CONTENT_POLICY_LINE: string
  currentTimeLine: (tz: string, now: Date) => string
}

export const PHASES = [
  'offer_gaps', 'probe', 'ask_next', 'explain_transfer', 'contaminated', 'closed', 'exhausted', 'complete',
  'verify_ask', 'verify_passed', 'verify_failed_scaffold', 'verify_failed_explain',
  'challenge_ask', 'challenge_passed', 'challenge_failed'
] as const

const FIXED_NOW = new Date('2026-11-30T03:04:05.000Z')
const PERSONA = 'Kamu adalah Tutor Fisika. Bicara santai tapi teliti.'

function states(m: TutorModules) {
  const gaps = m.conversationState.flattenTopicsToGaps(fixtureHandoff.session.topics)
  const fresh = m.conversationState.initTutorConversationState(gaps, { closeLoopQVerification: true, challengeEnabled: true })
  const clone = () => JSON.parse(JSON.stringify(fresh))
  const working = clone()
  Object.assign(working.gaps[0], {
    status: 'in_progress', turn_no: 2, attempts: 1, awaiting_evidence: true,
    last_verdict: 'fail', last_missing: ['hubungan gaya dan percepatan', 'satuan'], last_explanation: 'Gaya sebanding dengan percepatan.'
  })
  const verifying = clone()
  Object.assign(verifying.gaps[0], {
    status: 'verifying', turn_no: 2, attempts: 2, awaiting_evidence: true, last_verdict: 'pass',
    verification_question: 'Kalau massanya dua kali lipat, apa yang terjadi pada percepatannya?'
  })
  const challenge = clone()
  Object.assign(challenge.gaps[2], {
    status: 'verifying', challenge_attempts: 1,
    verification_question: 'Berapa energi kinetik bola 4 kg yang bergerak 2 m/s?'
  })
  const done = clone()
  for (const g of done.gaps) g.status = 'closed'
  return { fresh, working, verifying, challenge, done }
}

export function computeGolden(m: TutorModules, dm: DmConstants): Record<string, unknown> {
  const s = states(m)
  const staticTiers: Record<string, string[]> = {}
  for (const close of [false, true]) {
    for (const challenge of [false, true]) {
      staticTiers[`close=${close},challenge=${challenge}`] = m.promptTier.buildTutorStaticTiers({
        classLabel: 'Fisika 10A', closeLoopQVerification: close, challengeEnabled: challenge
      })
    }
  }
  const tiers = staticTiers['close=true,challenge=true']!
  const gapBlocks = {
    fresh_offer: m.promptTier.buildGapStateBlock({ state: s.fresh, phase: 'offer_gaps', activeGapId: null }),
    working_probe: m.promptTier.buildGapStateBlock({ state: s.working, phase: 'ask_next', activeGapId: 'cp-1' }),
    verifying_ask: m.promptTier.buildGapStateBlock({ state: s.verifying, phase: 'verify_ask', activeGapId: 'cp-1' }),
    challenge_ask: m.promptTier.buildGapStateBlock({ state: s.challenge, phase: 'challenge_ask', activeGapId: 'cp-3' }),
    all_done: m.promptTier.buildGapStateBlock({ state: s.done, phase: 'complete', activeGapId: null })
  }
  const closedForNext = JSON.parse(JSON.stringify(s.fresh))
  closedForNext.gaps[0].status = 'closed'
  closedForNext.gaps[1].status = 'skipped'
  const twoTopics = JSON.parse(JSON.stringify(s.fresh))
  twoTopics.gaps.push({ ...JSON.parse(JSON.stringify(twoTopics.gaps[2])), gap_id: 'cp-4', topic_id: 't-3', topic_label: 'Momentum', topic_order: 2, status: 'open' })
  twoTopics.gaps[0].status = 'closed'
  twoTopics.gaps[1].status = 'closed'

  const criterion = {
    descriptor: 'menjelaskan hubungan gaya, massa, dan percepatan',
    checkpointLabel: 'Hukum II Newton',
    sourceQuestions: [
      { questionPrompt: 'Mengapa benda bermassa besar lebih sulit dipercepat?', answerReference: 'a = F/m' },
      { questionPrompt: 'Apa pasangan gaya saat kamu mendorong tembok?' }
    ],
    originalAnswer: 'karena berat',
    studentAnswer: 'percepatan berbanding terbalik dengan massa'
  }
  const verificationInput = {
    checkpointLabel: 'Hukum II Newton',
    topicLabel: 'Hukum Newton',
    descriptor: 'menjelaskan hubungan gaya, massa, dan percepatan',
    sourceQuestions: criterion.sourceQuestions,
    lastExplanation: 'Gaya sebanding dengan percepatan.'
  }

  return {
    messages: {
      TUTOR_FAIL_CLOSED_MESSAGE: m.policy.TUTOR_FAIL_CLOSED_MESSAGE,
      TUTOR_JUDGE_UNAVAILABLE_MESSAGE: m.policy.TUTOR_JUDGE_UNAVAILABLE_MESSAGE,
      TUTOR_CLASS_INACTIVE_MESSAGE: m.policy.TUTOR_CLASS_INACTIVE_MESSAGE,
      TUTOR_SUPERSEDED_MESSAGE: m.policy.TUTOR_SUPERSEDED_MESSAGE,
      VERIFICATION_ASK_INTRO: m.verification.VERIFICATION_ASK_INTRO,
      CHALLENGE_ASK_INTRO: m.verification.CHALLENGE_ASK_INTRO,
      verificationAsk: m.verification.buildVerificationAskMessage('Apa yang terjadi?'),
      challengeAsk: m.verification.buildChallengeAskMessage('Apa yang terjadi?'),
      nextTopicIntro: [m.nextTopic.nextTopicIntro('Hukum Newton'), m.nextTopic.nextTopicIntro(null)],
      nextTopicQuestion: [m.nextTopic.nextTopicQuestion(1), m.nextTopic.nextTopicQuestion(3)],
      nextTopicAskOne: m.nextTopic.buildNextTopicAsk(closedForNext, 'cp-1'),
      nextTopicAskTwo: m.nextTopic.buildNextTopicAsk(twoTopics, 'cp-1'),
      NEXT_TOPICS_METADATA_KIND: m.nextTopic.NEXT_TOPICS_METADATA_KIND,
      GENERIC_MISSING_PHRASE: m.judge.GENERIC_MISSING_PHRASE,
      openings: [
        m.conversationState.composeTutorOpening({ classLabel: 'Fisika 10A', assessmentTitle: 'Ulangan', gapCount: 3 }),
        m.conversationState.composeTutorOpening({ classLabel: null, assessmentTitle: 'Ulangan', gapCount: 3 }),
        m.conversationState.composeTutorOpening({ classLabel: 'Fisika 10A', assessmentTitle: null, gapCount: 3 }),
        m.conversationState.composeTutorOpening({ classLabel: null, assessmentTitle: null, gapCount: 3 }),
        m.conversationState.composeTutorOpening({ classLabel: 'Fisika 10A', assessmentTitle: 'Ulangan', gapCount: 0 }),
        m.conversationState.composeTutorOpening({ classLabel: null, assessmentTitle: null, gapCount: 0 })
      ]
    },
    prompt: {
      TUTORING_POLICY_V1: m.policy.TUTORING_POLICY_V1,
      TUTORING_CLOSE_LOOP_ADDENDUM: m.policy.TUTORING_CLOSE_LOOP_ADDENDUM,
      TUTORING_CHALLENGE_ADDENDUM: m.policy.TUTORING_CHALLENGE_ADDENDUM,
      TUTORING_POLICY_VERSION: m.policy.TUTORING_POLICY_VERSION,
      TUTORING_POLICY: m.policy.TUTORING_POLICY,
      TUTORING_CHALLENGE_ATTEMPT_CAP: m.policy.TUTORING_CHALLENGE_ATTEMPT_CAP,
      FORCING_FUNCTIONS: m.policy.FORCING_FUNCTIONS,
      JUDGE_SYSTEM_PROMPT: m.judge.JUDGE_SYSTEM_PROMPT,
      judgeUserMessage: m.judge.buildJudgeUserMessage(criterion),
      CONFIDENCE_THRESHOLD: m.judge.CONFIDENCE_THRESHOLD,
      VERIFICATION_SYSTEM_PROMPT: m.verification.VERIFICATION_SYSTEM_PROMPT,
      verificationUserMessage: m.verification.buildVerificationUserMessage(verificationInput),
      VERIFICATION_QUESTION_LIMITS: [m.verification.VERIFICATION_QUESTION_MIN_CHARS, m.verification.VERIFICATION_QUESTION_MAX_CHARS],
      VERBATIM_NGRAM_SIZE: m.verbatim.VERBATIM_NGRAM_SIZE,
      phases: Object.fromEntries(PHASES.map((p) => [p, m.promptTier.phaseInstructionText(p)])),
      staticTiers,
      gapBlocks,
      REPLY_FORMATTING_LINE: dm.REPLY_FORMATTING_LINE,
      PLATFORM_CONTENT_POLICY_LINE: dm.PLATFORM_CONTENT_POLICY_LINE,
      currentTimeLine: dm.currentTimeLine('Asia/Jakarta', FIXED_NOW),
      dmSystem: [dm.REPLY_FORMATTING_LINE, dm.PLATFORM_CONTENT_POLICY_LINE, PERSONA, ...tiers].join('\n\n'),
      dmVolatileTail: `${dm.currentTimeLine('Asia/Jakarta', FIXED_NOW)}\n\n${gapBlocks.working_probe}`
    }
  }
}

export const GOLDEN_PERSONA = PERSONA
export const GOLDEN_NOW = FIXED_NOW
