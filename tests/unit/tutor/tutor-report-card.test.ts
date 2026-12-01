import { describe, expect, it } from 'vitest'
import { assessmentHasScore, nextTopicsFromMetadata, reportCardFromMetadata, resolvedTargetDescription } from '~~/app/lib/tutor/report-card'
import { tutorSubmissionResultUrl } from '~~/app/lib/tutor/submission-links'

type Meta = Record<string, any>

const fullMeta = (): Meta => ({
  kind: 'binderlab_report_card',
  session_ref: 'sess-1',
  submission_id: 'sub-1',
  assessment: {
    title: 'Essay 1',
    class_label: 'Biology 101',
    graded_at: '2026-09-14T10:00:00Z',
    score: 82,
    max_score: 100
  },
  questions: [{ q: 'anything opaque here' }],
  gaps: [
    {
      gap_id: 'g1',
      criterion_name: 'Thesis',
      question_id: 'q1',
      question_prompt: 'Explain photosynthesis.',
      question_number: 1,
      awarded_level: 2,
      target_level: 4,
      max_level: 5
    },
    {
      gap_id: 'g2',
      criterion_name: 'Evidence',
      awarded_level: 1,
      target_level: 3,
      max_level: 5
    }
  ]
})

describe('TutorReportCard.fromMetadata', () => {
  it('parses a complete payload', () => {
    const card = reportCardFromMetadata(fullMeta())!
    expect(card).not.toBeNull()
    expect(card.sessionRef).toBe('sess-1')
    expect(card.submissionId).toBe('sub-1')
    expect(card.assessment.title).toBe('Essay 1')
    expect(card.assessment.classLabel).toBe('Biology 101')
    expect(card.assessment.gradedAt).toEqual(new Date(Date.UTC(2026, 8, 14, 10, 0, 0)))
    expect(card.assessment.score).toBe(82)
    expect(card.assessment.maxScore).toBe(100)
    expect(assessmentHasScore(card.assessment)).toBe(true)

    expect(card.gaps).toHaveLength(2)
    const g1 = card.gaps[0]!
    expect(g1.gapId).toBe('g1')
    expect(g1.criterionName).toBe('Thesis')
    expect(g1.questionId).toBe('q1')
    expect(g1.questionPrompt).toBe('Explain photosynthesis.')
    expect(g1.questionNumber).toBe(1)
    expect(g1.awardedLevel).toBe(2)
    expect(g1.targetLevel).toBe(4)
    expect(g1.maxLevel).toBe(5)

    const g2 = card.gaps[card.gaps.length - 1]!
    expect(g2.questionId).toBeNull()
    expect(g2.questionPrompt).toBeNull()
    expect(g2.questionNumber).toBeNull()
  })

  it('returns null when kind is wrong', () => {
    const meta = fullMeta()
    meta.kind = 'something_else'
    expect(reportCardFromMetadata(meta)).toBeNull()
  })

  it('returns null when kind is absent', () => {
    const meta = fullMeta()
    delete meta.kind
    expect(reportCardFromMetadata(meta)).toBeNull()
  })

  it('returns null for null metadata', () => {
    expect(reportCardFromMetadata(null)).toBeNull()
  })

  it('is tolerant of missing fields (kind only)', () => {
    const card = reportCardFromMetadata({ kind: 'binderlab_report_card' })!
    expect(card).not.toBeNull()
    expect(card.sessionRef).toBe('')
    expect(card.submissionId).toBe('')
    expect(card.assessment.title).toBeNull()
    expect(card.assessment.classLabel).toBeNull()
    expect(card.assessment.gradedAt).toBeNull()
    expect(assessmentHasScore(card.assessment)).toBe(false)
    expect(card.gaps).toEqual([])
  })

  it('hasScore is false when only one side of the score is present', () => {
    const meta = fullMeta()
    delete meta.assessment.max_score
    const card = reportCardFromMetadata(meta)!
    expect(card.assessment.score).toBe(82)
    expect(card.assessment.maxScore).toBeNull()
    expect(assessmentHasScore(card.assessment)).toBe(false)
  })

  it('parses enriched gap fields and resolves the target descriptor', () => {
    const meta = fullMeta()
    meta.gaps[0] = {
      gap_id: 'g1',
      criterion_name: 'Thesis',
      awarded_level: 2,
      target_level: 4,
      max_level: 5,
      criterion_feedback: 'State your claim up front.',
      level_descriptions: [
        { score: 2, description: 'Vague claim' },
        { score: 4, description: 'Clear, arguable thesis' }
      ]
    }
    const gap = reportCardFromMetadata(meta)!.gaps[0]!
    expect(gap.criterionFeedback).toBe('State your claim up front.')
    expect(gap.levelDescriptions).toHaveLength(2)
    expect(resolvedTargetDescription(gap)).toBe('Clear, arguable thesis')
  })

  it('prefers an explicit target_level_description', () => {
    const meta = fullMeta()
    meta.gaps[0] = {
      gap_id: 'g1',
      criterion_name: 'Thesis',
      target_level: 4,
      target_level_description: 'Explicit target prose',
      level_descriptions: [{ score: 4, description: 'Ladder rung prose' }]
    }
    const gap = reportCardFromMetadata(meta)!.gaps[0]!
    expect(resolvedTargetDescription(gap)).toBe('Explicit target prose')
  })

  it('does not throw on wrong-typed fields (never a CastError)', () => {
    const c1 = reportCardFromMetadata({ kind: 'binderlab_report_card', assessment: 'foo', gaps: [] })!
    expect(c1).not.toBeNull()
    expect(c1.assessment.title).toBeNull()
    expect(assessmentHasScore(c1.assessment)).toBe(false)

    const c2 = reportCardFromMetadata({ kind: 'binderlab_report_card', gaps: {} })!
    expect(c2.gaps).toEqual([])

    const c3 = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      gaps: [{ gap_id: 'g1', criterion_name: 'Thesis', level_descriptions: 'not-a-list' }]
    })!
    expect(c3.gaps).toHaveLength(1)
    expect(c3.gaps[0]!.levelDescriptions).toEqual([])
  })

  it('accepts camelCase keys', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      sessionRef: 'sess-2',
      submissionId: 'sub-2',
      assessment: { classLabel: 'Math', maxScore: 50, score: 40 },
      gaps: [
        {
          gapId: 'g9',
          criterionName: 'Working',
          awardedLevel: 1,
          questionId: 'q9',
          questionPrompt: 'Solve for x.',
          questionNumber: 2
        }
      ]
    })!
    expect(card.sessionRef).toBe('sess-2')
    expect(card.submissionId).toBe('sub-2')
    expect(card.assessment.classLabel).toBe('Math')
    expect(assessmentHasScore(card.assessment)).toBe(true)
    expect(card.gaps).toHaveLength(1)
    const g = card.gaps[0]!
    expect(g.gapId).toBe('g9')
    expect(g.awardedLevel).toBe(1)
    expect(g.questionId).toBe('q9')
    expect(g.questionPrompt).toBe('Solve for x.')
    expect(g.questionNumber).toBe(2)
  })

  it('parses topic fields, descriptor and weak_source_refs on a gap', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      gaps: [
        {
          gap_id: 'g1',
          criterion_name: 'Encapsulation',
          topic_id: 't1',
          topic_label: 'OOP Concepts',
          topic_order: 0,
          descriptor: 'Hides internal state.',
          weak_source_refs: [
            {
              question_id: 'q3',
              question_prompt: 'Define encapsulation.',
              score: 2,
              criterion_feedback: 'Partial.'
            }
          ]
        }
      ]
    })!
    expect(card.gaps).toHaveLength(1)
    const gap = card.gaps[0]!
    expect(gap.topicId).toBe('t1')
    expect(gap.topicLabel).toBe('OOP Concepts')
    expect(gap.topicOrder).toBe(0)
    expect(gap.descriptor).toBe('Hides internal state.')
    expect(gap.weakSourceRefs).toHaveLength(1)
    expect(gap.weakSourceRefs[0]!.questionId).toBe('q3')
    expect(gap.weakSourceRefs[0]!.score).toBe(2)
    expect(gap.weakSourceRefs[0]!.criterionFeedback).toBe('Partial.')
  })

  it('flattens the nested topics[] payload (buildTopicHandoffPayload)', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      session_ref: 'sess-9',
      assessment: {
        title: 'Midterm',
        class_label: 'CS 101',
        graded_at: '2026-09-15T09:00:00Z',
        score: 70,
        max_score: 100
      },
      topics: [
        {
          topic_id: 't2',
          topic_label: 'Recursion',
          topic_order: 1,
          checkpoints: [
            {
              gap_id: 'gp-b',
              checkpoint_id: 'cp-b',
              checkpoint_label: 'Base case',
              descriptor: 'Identifies a terminating base case.',
              student_status: 'gap',
              source_questions: [
                {
                  question_id: 'q5',
                  question_prompt: 'Write factorial recursively.',
                  answer_reference: 'n * fact(n-1)'
                }
              ],
              weak_source_refs: [
                {
                  question_id: 'q5',
                  question_prompt: 'Write factorial recursively.',
                  score: 1,
                  criterion_feedback: 'No base case.'
                }
              ],
              student_answer: 'return n * fact(n-1)',
              criterion_feedback: 'Missing base case.'
            }
          ]
        },
        {
          topic_id: 't1',
          topic_label: 'Pointers',
          topic_order: 0,
          checkpoints: [
            {
              gap_id: 'gp-a',
              checkpoint_id: 'cp-a',
              checkpoint_label: 'Dereferencing',
              descriptor: 'Reads the value at an address.',
              student_status: 'gap',
              source_questions: [{ question_id: 'q1', question_prompt: 'What is *p?' }],
              weak_source_refs: [],
              student_answer: '',
              criterion_feedback: null
            }
          ]
        }
      ]
    })!

    expect(card).not.toBeNull()
    expect(card.assessment.title).toBe('Midterm')
    expect(card.gaps).toHaveLength(2)

    const byId = new Map(card.gaps.map(g => [g.gapId, g]))
    const a = byId.get('gp-a')!
    expect(a.criterionName).toBe('Dereferencing')
    expect(a.topicId).toBe('t1')
    expect(a.topicLabel).toBe('Pointers')
    expect(a.topicOrder).toBe(0)
    expect(a.descriptor).toBe('Reads the value at an address.')
    expect(a.questionId).toBe('q1')
    expect(a.questionPrompt).toBe('What is *p?')
    expect(a.weakSourceRefs).toEqual([])
    expect(a.awardedLevel).toBeNull()
    expect(a.targetLevel).toBeNull()

    const b = byId.get('gp-b')!
    expect(b.criterionName).toBe('Base case')
    expect(b.topicId).toBe('t2')
    expect(b.topicOrder).toBe(1)
    expect(b.criterionFeedback).toBe('Missing base case.')
    expect(b.weakSourceRefs).toHaveLength(1)
    expect(b.weakSourceRefs[0]!.questionId).toBe('q5')
    expect(b.weakSourceRefs[0]!.score).toBe(1)
  })

  it('prefers a non-empty flat gaps[] over topics[] when both are present', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      gaps: [{ gap_id: 'flat', criterion_name: 'Flat wins' }],
      topics: [
        {
          topic_id: 't1',
          checkpoints: [{ gap_id: 'nested', checkpoint_label: 'Ignored' }]
        }
      ]
    })!
    expect(card.gaps).toHaveLength(1)
    expect(card.gaps[0]!.gapId).toBe('flat')
  })

  it('flattens topics[] when gaps[] is present but empty', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      gaps: [],
      topics: [
        {
          topic_id: 't1',
          topic_label: 'T',
          topic_order: 0,
          checkpoints: [{ gap_id: 'n1', checkpoint_label: 'C1' }]
        }
      ]
    })!
    expect(card.gaps).toHaveLength(1)
    expect(card.gaps[0]!.gapId).toBe('n1')
    expect(card.gaps[0]!.criterionName).toBe('C1')
    expect(card.gaps[0]!.topicId).toBe('t1')
  })

  it('nested flatten does not throw on wrong-typed topics/checkpoints', () => {
    const c1 = reportCardFromMetadata({ kind: 'binderlab_report_card', topics: 'not-a-list' })!
    expect(c1.gaps).toEqual([])

    const c2 = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      topics: [{ topic_id: 't1', checkpoints: 'not-a-list' }, 'not-a-map']
    })!
    expect(c2.gaps).toEqual([])
  })
})

describe('teacher_name / course_name / topic_miss_summary (2026-09-17)', () => {
  it('reads teacher/course from assessment', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      assessment: { title: 'Quiz 1', teacher_name: 'Dr. Ada', course_name: 'Discrete Math' }
    })!
    expect(card.assessment.teacherName).toBe('Dr. Ada')
    expect(card.assessment.courseName).toBe('Discrete Math')
  })

  it('falls back to top-level teacher/course when assessment omits them', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      teacher_name: 'Dr. Ada',
      course_name: 'Discrete Math',
      assessment: { title: 'Quiz 1' }
    })!
    expect(card.assessment.teacherName).toBe('Dr. Ada')
    expect(card.assessment.courseName).toBe('Discrete Math')
  })

  it('assessment value wins over top-level; blank falls through', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      teacher_name: 'Top Teacher',
      assessment: { teacher_name: '   ', course_name: 'Assessment Course' },
      course_name: 'Top Course'
    })!
    expect(card.assessment.teacherName).toBe('Top Teacher')
    expect(card.assessment.courseName).toBe('Assessment Course')
  })

  it('null when neither shape carries them', () => {
    const card = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      assessment: { title: 'Quiz 1' }
    })!
    expect(card.assessment.teacherName).toBeNull()
    expect(card.assessment.courseName).toBeNull()
  })

  it('topic_miss_summary parses on flat gap and nested checkpoint', () => {
    const flat = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      gaps: [{ gap_id: 'g1', criterion_name: 'c1', topic_miss_summary: 'Missed X' }]
    })!
    expect(flat.gaps).toHaveLength(1)
    expect(flat.gaps[0]!.topicMissSummary).toBe('Missed X')

    const nested = reportCardFromMetadata({
      kind: 'binderlab_report_card',
      topics: [
        {
          topic_id: 't1',
          topic_label: 'T',
          checkpoints: [{ gap_id: 'n1', topic_miss_summary: 'Missed Y' }]
        }
      ]
    })!
    expect(nested.gaps).toHaveLength(1)
    expect(nested.gaps[0]!.topicMissSummary).toBe('Missed Y')
  })
})

describe('tutorSubmissionResultUrl', () => {
  it('builds the result page url from the submission id', () => {
    expect(tutorSubmissionResultUrl('sub-1')).toBe('https://binderlab.app/submissions/sub-1/result')
  })
})

describe('TutorReportCard.nextTopicsFromMetadata', () => {
  const nextMeta = (): Meta => ({
    kind: 'tutor_next_topics',
    topics: [
      {
        topic_id: 't-int',
        topic_label: 'Integral',
        topic_order: 2,
        checkpoints: [
          { gap_id: 'b1', checkpoint_label: 'CP b1' },
          { gap_id: 'b2', checkpoint_label: 'CP b2' }
        ]
      },
      {
        topic_id: 't-lim',
        topic_label: 'Limit',
        topic_order: 3,
        checkpoints: [{ gap_id: 'c1', checkpoint_label: 'CP c1' }]
      }
    ]
  })

  it('parses the unsolved topics into chip-ready gaps', () => {
    const card = nextTopicsFromMetadata(nextMeta())!
    expect(card).not.toBeNull()
    expect(card.gaps.map(g => g.gapId)).toEqual(['b1', 'b2', 'c1'])
    expect(new Set(card.gaps.map(g => g.topicLabel))).toEqual(new Set(['Integral', 'Limit']))
    expect(assessmentHasScore(card.assessment)).toBe(false)
  })

  it('is not a report card, and a report card is not next topics', () => {
    expect(reportCardFromMetadata(nextMeta())).toBeNull()
    expect(nextTopicsFromMetadata(fullMeta())).toBeNull()
  })

  it('returns null for missing, empty or malformed metadata', () => {
    expect(nextTopicsFromMetadata(null)).toBeNull()
    expect(nextTopicsFromMetadata({})).toBeNull()
    expect(nextTopicsFromMetadata({ kind: 'tutor_next_topics', topics: [] })).toBeNull()
    expect(nextTopicsFromMetadata({ kind: 'tutor_next_topics', topics: 'nope' })).toBeNull()
  })
})
