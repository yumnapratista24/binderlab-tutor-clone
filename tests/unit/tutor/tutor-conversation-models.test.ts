import { describe, expect, it } from 'vitest'
import { tutorConversationFromJson, tutorGapFromJson, tutorGapStatusFromString } from '~~/app/lib/tutor/conversation'
import { gapStatusBadgeVariant, gapStatusLabelKey } from '~~/app/lib/tutor/status-ui'
import { makeT } from './l10n'

const t = makeT('en')

describe('tutorGapStatusFromString', () => {
  it('maps every known wire status', () => {
    expect(tutorGapStatusFromString('open')).toBe('open')
    expect(tutorGapStatusFromString('passed')).toBe('passed')
    expect(tutorGapStatusFromString('in_progress')).toBe('inProgress')
    expect(tutorGapStatusFromString('verifying')).toBe('verifying')
    expect(tutorGapStatusFromString('closed')).toBe('closed')
    expect(tutorGapStatusFromString('exhausted')).toBe('exhausted')
    expect(tutorGapStatusFromString('skipped')).toBe('skipped')
    expect(tutorGapStatusFromString('disputed')).toBe('disputed')
    expect(tutorGapStatusFromString('abandoned')).toBe('abandoned')
  })

  it('falls back to unknown for unrecognised / null', () => {
    expect(tutorGapStatusFromString('brand_new')).toBe('unknown')
    expect(tutorGapStatusFromString('Passed')).toBe('unknown')
    expect(tutorGapStatusFromString(null)).toBe('unknown')
    expect(tutorGapStatusFromString('')).toBe('unknown')
  })
})

describe('TutorGapStatus label + badge variant', () => {
  it('labels match the English bundle', () => {
    expect(t(gapStatusLabelKey('open'))).toBe('Identified')
    expect(t(gapStatusLabelKey('passed'))).toBe('Ready to test')
    expect(t(gapStatusLabelKey('inProgress'))).toBe('In progress')
    expect(t(gapStatusLabelKey('verifying'))).toBe('Being tested')
    expect(t(gapStatusLabelKey('closed'))).toBe('Closed')
    expect(t(gapStatusLabelKey('exhausted'))).toBe('Needs lecturer')
    expect(t(gapStatusLabelKey('skipped'))).toBe('Skipped')
    expect(t(gapStatusLabelKey('disputed'))).toBe('Sent to lecturer')
    expect(t(gapStatusLabelKey('abandoned'))).toBe('Abandoned')
    expect(t(gapStatusLabelKey('unknown'))).toBe('Unknown')
  })

  it('badge variant classifies by tone', () => {
    expect(gapStatusBadgeVariant('open')).toBe('neutral')
    expect(gapStatusBadgeVariant('passed')).toBe('neutral')
    expect(gapStatusBadgeVariant('inProgress')).toBe('primary')
    expect(gapStatusBadgeVariant('verifying')).toBe('primary')
    expect(gapStatusBadgeVariant('closed')).toBe('success')
    expect(gapStatusBadgeVariant('exhausted')).toBe('danger')
    expect(gapStatusBadgeVariant('skipped')).toBe('neutral')
    expect(gapStatusBadgeVariant('disputed')).toBe('primary')
    expect(gapStatusBadgeVariant('abandoned')).toBe('neutral')
    expect(gapStatusBadgeVariant('unknown')).toBe('neutral')
  })
})

describe('TutorConversation.fromJson', () => {
  it('parses status + gaps with runtime fields', () => {
    const conversation = tutorConversationFromJson({
      status: 'active',
      gaps: [
        {
          gap_id: 'g1',
          criterion_name: 'Thesis',
          question_id: 'q1',
          question_prompt: 'Explain photosynthesis.',
          question_number: 1,
          status: 'in_progress',
          turn_no: 2,
          attempts: 3,
          awaiting_evidence: true,
          last_verdict: 'fail',
          last_missing: ['a counter-argument', 'explicit evidence'],
          level_descriptions: [
            { score: 1, description: 'weak' },
            { score: 4, description: 'strong' }
          ]
        },
        {
          gap_id: 'g2',
          criterion_name: 'Evidence',
          status: 'closed'
        }
      ]
    })

    expect(conversation.status).toBe('active')
    expect(conversation.gaps).toHaveLength(2)

    const g1 = conversation.gaps[0]!
    expect(g1.gapId).toBe('g1')
    expect(g1.criterionName).toBe('Thesis')
    expect(g1.questionId).toBe('q1')
    expect(g1.questionPrompt).toBe('Explain photosynthesis.')
    expect(g1.questionNumber).toBe(1)
    expect(g1.status).toBe('inProgress')
    expect(g1.turnNo).toBe(2)
    expect(g1.attempts).toBe(3)
    expect(g1.awaitingEvidence).toBe(true)
    expect(g1.lastVerdict).toBe('fail')
    expect(g1.lastMissing).toEqual(['a counter-argument', 'explicit evidence'])
    expect(tutorGapFromJson({ gap_id: 'g', last_missing: 'solo' }).lastMissing).toEqual(['solo'])
    expect(g1.levelDescriptions).toHaveLength(2)
    expect(g1.levelDescriptions[g1.levelDescriptions.length - 1]!.description).toBe('strong')

    const g2 = conversation.gaps[conversation.gaps.length - 1]!
    expect(g2.status).toBe('closed')
    expect(g2.turnNo).toBe(0)
    expect(g2.attempts).toBe(0)
    expect(g2.awaitingEvidence).toBe(false)
    expect(g2.lastVerdict).toBeNull()
    expect(g2.questionId).toBeNull()
    expect(g2.questionPrompt).toBeNull()
    expect(g2.questionNumber).toBeNull()
  })

  it('parses topic fields, descriptor and weak_source_refs', () => {
    const gap = tutorGapFromJson({
      gap_id: 'g',
      status: 'open',
      topic_id: 't1',
      topic_label: 'OOP Concepts',
      topic_order: 2,
      descriptor: 'Explains encapsulation precisely.',
      weak_source_refs: [
        {
          question_id: 'q3',
          question_prompt: 'Define encapsulation.',
          score: 1.5,
          criterion_feedback: 'Missed access modifiers.'
        },
        'not-a-map'
      ]
    })
    expect(gap.topicId).toBe('t1')
    expect(gap.topicLabel).toBe('OOP Concepts')
    expect(gap.topicOrder).toBe(2)
    expect(gap.descriptor).toBe('Explains encapsulation precisely.')
    expect(gap.weakSourceRefs).toHaveLength(1)
    const ref = gap.weakSourceRefs[0]!
    expect(ref.questionId).toBe('q3')
    expect(ref.questionPrompt).toBe('Define encapsulation.')
    expect(ref.score).toBe(1.5)
    expect(ref.criterionFeedback).toBe('Missed access modifiers.')
  })

  it('reads checkpoint_label as the criterion name (topic-path shape)', () => {
    const gap = tutorGapFromJson({
      gap_id: 'g',
      status: 'open',
      checkpoint_label: 'Explains encapsulation',
      descriptor: 'Explains encapsulation precisely.',
      topic_id: 't1',
      topic_label: 'OOP Concepts',
      topic_order: 0
    })
    expect(gap.criterionName).toBe('Explains encapsulation')

    expect(tutorGapFromJson({ gap_id: 'g', checkpointLabel: 'Handles nulls' }).criterionName).toBe('Handles nulls')

    expect(tutorGapFromJson({ gap_id: 'g', criterion_name: 'Legacy criterion' }).criterionName).toBe('Legacy criterion')
  })

  it('a gap with no topic fields parses them to null/empty', () => {
    const gap = tutorGapFromJson({ gap_id: 'g', status: 'open' })
    expect(gap.topicId).toBeNull()
    expect(gap.topicLabel).toBeNull()
    expect(gap.topicOrder).toBeNull()
    expect(gap.descriptor).toBeNull()
    expect(gap.weakSourceRefs).toEqual([])
  })

  it('weak_source_refs tolerates camelCase and a wrong-typed field', () => {
    const camel = tutorGapFromJson({ gap_id: 'g', weakSourceRefs: [{ questionId: 'q', score: '3' }] })
    expect(camel.weakSourceRefs).toHaveLength(1)
    expect(camel.weakSourceRefs[0]!.score).toBe(3)
    expect(tutorGapFromJson({ gap_id: 'g', weak_source_refs: 'nope' }).weakSourceRefs).toEqual([])
  })

  it('accepts camelCase question keys', () => {
    const gap = tutorGapFromJson({
      gapId: 'g',
      status: 'open',
      questionId: 'q9',
      questionPrompt: 'What is entropy?',
      questionNumber: 3
    })
    expect(gap.questionId).toBe('q9')
    expect(gap.questionPrompt).toBe('What is entropy?')
    expect(gap.questionNumber).toBe(3)
  })

  it('question_number tolerates a numeric string and absence', () => {
    expect(tutorGapFromJson({ gap_id: 'g', question_number: '4' }).questionNumber).toBe(4)
    expect(tutorGapFromJson({ gap_id: 'g' }).questionNumber).toBeNull()
  })

  it('is tolerant of missing/extra fields and unknown status', () => {
    const conversation = tutorConversationFromJson({
      gaps: [{ gap_id: 'g1', status: 'time_travelling', extra: 'ignored' }],
      unexpected: 'ignored'
    })
    expect(conversation.status).toBe('')
    expect(conversation.gaps).toHaveLength(1)
    const g = conversation.gaps[0]!
    expect(g.status).toBe('unknown')
    expect(g.statusRaw).toBe('time_travelling')
    expect(g.criterionName).toBe('')
    expect(g.levelDescriptions).toEqual([])
  })

  it('empty gaps when the field is absent', () => {
    const conversation = tutorConversationFromJson({ status: 'completed' })
    expect(conversation.status).toBe('completed')
    expect(conversation.gaps).toEqual([])
  })

  it('does not throw on wrong-typed fields (never a CastError)', () => {
    const t1 = tutorConversationFromJson({ status: 'active', gaps: {} })
    expect(t1.gaps).toEqual([])

    const t2 = tutorConversationFromJson({
      gaps: [{ gap_id: 'g1', status: 'open', level_descriptions: 'not-a-list' }]
    })
    expect(t2.gaps).toHaveLength(1)
    expect(t2.gaps[0]!.levelDescriptions).toEqual([])
  })

  it('parses topic_miss_summary per gap (2026-09-17)', () => {
    const conv = tutorConversationFromJson({
      status: 'active',
      gaps: [
        {
          gap_id: 'g1',
          status: 'open',
          topic_id: 't1',
          topic_miss_summary: 'Forgot to prove surjectivity'
        },
        { gap_id: 'g2', status: 'open', topic_id: 't2' }
      ]
    })
    expect(conv.gaps[0]!.topicMissSummary).toBe('Forgot to prove surjectivity')
    expect(conv.gaps[conv.gaps.length - 1]!.topicMissSummary).toBeNull()
  })
})
