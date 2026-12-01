import { describe, expect, it } from 'vitest'
import { agentFromResponse, agentPatch, mapAgentErrors, validateAgentForm } from '~~/app/lib/admin/agent'
import { adminConversationDetailFromJson, checkpointLabelForEvent, disputeReasonByGap, tutorEventsFromJson } from '~~/app/lib/admin/conversation'
import { safeAdminNext } from '~~/app/lib/admin/nav'
import { statsRangeQuery } from '~~/app/lib/admin/students'

describe('agent form', () => {
  const { form } = agentFromResponse({ agent: { id: 'b', name: 'Tutor', username: 'tutor', avatar: null, description: null, system_prompt: 'x', is_active: true } })

  it('patches only changed fields and nulls an emptied avatar', () => {
    expect(agentPatch(form, { ...form })).toEqual({})
    expect(agentPatch({ ...form, avatar: 'https://a.test/x.png' }, { ...form, avatar: '' })).toEqual({ avatar: null })
    expect(agentPatch(form, { ...form, systemPrompt: ' new ', isActive: false })).toEqual({ system_prompt: ' new ', is_active: false })
  })

  it('validates like the server', () => {
    expect(validateAgentForm({ ...form, username: 'Bad Name', avatar: 'ftp://x' })).toEqual({
      username: 'admin.agent.errors.username',
      avatar: 'admin.agent.errors.avatar'
    })
    expect(validateAgentForm(form)).toEqual({})
  })

  it('maps 422 field paths', () => {
    expect(mapAgentErrors({ status: 422, code: 'VALIDATION_ERROR', message: null, retryAfterMs: null, fields: [{ path: 'system_prompt', message: 'max' }] })).toEqual({
      systemPrompt: 'admin.agent.errors.systemPrompt'
    })
  })
})

describe('conversation detail and events', () => {
  const detail = adminConversationDetailFromJson({
    conversation: { id: 'c1', bot_id: 'b', title: 'T' },
    tutor: { status: 'active', session_ref: 's', version: 3, gaps: [{ gap_id: 'cp-1', binderlab_gap_id: 'ext-1', checkpoint_label: 'Limit', status: 'in_progress' }] },
    class_tutor: { id: 'ct', class_label: 'A', status: 'active', teacher_name: 'Pak X', course_name: 'Kalkulus' },
    student: { display_name: 'Ani', email: 'ani@x.id' },
    tutor_url: 'https://t/x'
  })

  it('keeps the binderlab gap id next to the runtime gap', () => {
    expect(detail.gaps[0]).toMatchObject({ binderlabGapId: 'ext-1', gap: { gapId: 'cp-1', criterionName: 'Limit' } })
    expect(detail.version).toBe(3)
  })

  it('orders events by time, maps dispute reasons and labels by external gap id', () => {
    const events = tutorEventsFromJson({
      events: [
        { seq: 2, gap_id: 'ext-1', type: 'disputed', actor: 'student', payload: { reason: ' soal ambigu ' }, occurred_at: '2026-12-01T10:00:00Z' },
        { seq: 1, gap_id: 'ext-1', type: 'judged', actor: 'system', payload: { verdict: 'fail' }, occurred_at: '2026-12-01T09:00:00Z' }
      ]
    })
    expect(events.map(e => e.type)).toEqual(['judged', 'disputed'])
    expect(disputeReasonByGap(events).get('ext-1')).toBe('soal ambigu')
    expect(checkpointLabelForEvent('ext-1', detail.gaps)).toBe('Limit')
    expect(checkpointLabelForEvent('zzz', detail.gaps)).toBe('zzz')
  })
})

describe('admin helpers', () => {
  it('keeps next inside /admin', () => {
    expect(safeAdminNext('/admin/students')).toBe('/admin/students')
    for (const bad of ['/', 'https://x.test', '/admin/login', '//admin', undefined]) expect(safeAdminNext(bad)).toBe('/admin')
  })

  it('makes the stats end date inclusive', () => {
    expect(statsRangeQuery('2026-12-01', '2026-12-31')).toEqual({ from: '2026-12-01', to: '2027-01-01' })
    expect(statsRangeQuery('', '')).toEqual({})
  })
})
