import { describe, expect, it } from 'vitest'
import { tutorTopicSelectMessage } from '~~/app/lib/tutor/gap-tracker'
import { TUTOR_NEXT_TOPICS_KIND, TUTOR_REPORT_CARD_KIND } from '~~/app/lib/tutor/report-card'
import { tutorGapStatusFromString } from '~~/app/lib/tutor/conversation'
import { startChatTurn } from '~~/app/lib/tutor/chat-turn'

describe('hardcoded literals', () => {
  it('topic select messages are byte-identical to Flutter', () => {
    expect(tutorTopicSelectMessage('Tabel Kebenaran')).toBe('Ayo mulai dari topik: Tabel Kebenaran.')
    expect(tutorTopicSelectMessage('  ')).toBe('Aku mau lanjut ke topik berikutnya.')
  })

  it('metadata kinds', () => {
    expect(TUTOR_REPORT_CARD_KIND).toBe('binderlab_report_card')
    expect(TUTOR_NEXT_TOPICS_KIND).toBe('tutor_next_topics')
  })

  it('wire statuses', () => {
    const wire = ['open', 'passed', 'in_progress', 'verifying', 'closed', 'exhausted', 'skipped', 'disputed', 'abandoned']
    expect(wire.map(tutorGapStatusFromString)).not.toContain('unknown')
  })

  it('optimistic id prefixes', () => {
    const turn = startChatTurn('c1', 'hi', new Date(0), 'x')
    expect(turn.user.id).toBe('temp-user-x')
    expect(turn.assistant.id).toBe('temp-asst-x')
  })
})
