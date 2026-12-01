import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import TopicChips from '~/components/tutor/TopicChips.vue'
import FocusPanel from '~/components/tutor/FocusPanel.vue'
import ScorePillView from '~/components/tutor/ScorePillView.vue'
import ScorePill from '~/components/tutor/ScorePill.vue'
import TutorNavbar from '~/components/tutor/TutorNavbar.vue'
import AssessmentResultButton from '~/components/tutor/AssessmentResultButton.vue'
import ConfirmDialog from '~/components/ui/ConfirmDialog.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import AppToastHost from '~/components/ui/AppToastHost.vue'
import { reportCardFromMetadata } from '~/lib/tutor/report-card'
import { tutorConversationFromJson } from '~/lib/tutor/conversation'
import { tutorTopicProgress, tutorTopicProgressFromReport } from '~/lib/tutor/topic-progress'
import { openingMessage, tutorState } from '../fixtures/mock-tutor-api'
import type { TutorGapActionOutcome } from '~/lib/tutor/gap-tracker'

const card = reportCardFromMetadata(openingMessage('mock-md1').metadata)!
const live = tutorConversationFromJson(tutorState('mock-md1'))
const agent = { id: 'mathai-bot', name: 'MATHai', username: 'mathai', avatar: null, isTutor: true }
const body = () => document.body

afterEach(() => {
  vi.useRealTimers()
  document.body.querySelectorAll('[data-testid="focus-popover"]').forEach(n => n.remove())
})

const mouse = (type: string) => new PointerEvent(type, { pointerType: 'mouse', bubbles: true })

describe('TopicChips', () => {
  it('renders one chip per labelled topic in topic order and emits the label', async () => {
    const w = await mountSuspended(TopicChips, { props: { card } })
    const chips = w.findAll('button')
    expect(chips.map(c => c.text())).toEqual(['Fungsi Surjektif & Bijektif', 'Tabel Kebenaran', 'Induksi Matematika'])
    await chips[1]!.trigger('click')
    expect(w.emitted('select')).toEqual([['Tabel Kebenaran']])
  })

  it('renders nothing when no topic carries a label', async () => {
    const bare = reportCardFromMetadata({ kind: 'binderlab_report_card', gaps: [{ gap_id: 'g1', criterion_name: 'x' }] })!
    const w = await mountSuspended(TopicChips, { props: { card: bare } })
    expect(w.find('button').exists()).toBe(false)
  })
})

describe('AppBadge', () => {
  it('maps variants to the Flutter palette', async () => {
    const w = await mountSuspended(AppBadge, { props: { label: 'Selesai', variant: 'success' } })
    expect(w.text()).toBe('Selesai')
    expect(w.attributes('data-variant')).toBe('success')
    expect(w.classes()).toContain('bg-[rgba(163,230,53,0.22)]')
  })
})

describe('FocusPanel', () => {
  it('shows the title line, heading, topic rows with status and miss lines (id)', async () => {
    const w = await mountSuspended(FocusPanel, {
      props: { title: 'UTS', score: 78, maxScore: 100, topics: tutorTopicProgress(live.gaps).topics }
    })
    expect(w.get('[data-testid="focus-title"]').text()).toBe('UTS · Nilai 78 dari 100')
    expect(w.text()).toContain('Area yang Perlu Difokuskan:')
    const rows = w.findAll('[data-testid="focus-topic"]')
    expect(rows).toHaveLength(3)
    expect(rows[0]!.text()).toContain('Fungsi Surjektif & Bijektif')
    expect(rows[0]!.text()).toContain('Sedang berjalan')
    expect(rows[0]!.text()).toContain('Lupa membuktikan setiap anggota kodomain punya pasangan.')
    expect(rows[1]!.text()).toContain('Selesai')
    expect(rows[2]!.text()).toContain('Belum dimulai')
    expect(w.find('[data-testid="focus-actions"]').exists()).toBe(false)
  })

  it('omits the title when there is neither title nor score, and labels the Other group', async () => {
    const topics = tutorTopicProgressFromReport([
      { ...card.gaps[0]!, topicId: null, topicLabel: null, topicMissSummary: null }
    ]).topics
    const w = await mountSuspended(FocusPanel, { props: { title: '  ', score: null, maxScore: 100, topics } })
    expect(w.find('[data-testid="focus-title"]').exists()).toBe(false)
    expect(w.get('[data-testid="focus-topic"]').text()).toContain('Lainnya')
  })

  it('shows Skip/Dispute only on the active topic; busy spins one and disables both', async () => {
    const topics = tutorTopicProgress(live.gaps).topics
    const w = await mountSuspended(FocusPanel, {
      props: { title: 'UTS', score: 78, maxScore: 100, topics, activeTopicId: 't1', actionsEnabled: true }
    })
    const actions = w.findAll('[data-testid="focus-actions"]')
    expect(actions).toHaveLength(1)
    const [skip, dispute] = actions[0]!.findAll('button')
    expect(skip!.text()).toBe('Lewati')
    expect(dispute!.text()).toBe('Ajukan keberatan')
    await skip!.trigger('click')
    await dispute!.trigger('click')
    expect(w.emitted('skip')).toHaveLength(1)
    expect(w.emitted('dispute')).toHaveLength(1)

    await w.setProps({ actionBusy: 'skip' })
    const [busySkip, busyDispute] = w.get('[data-testid="focus-actions"]').findAll('button')
    expect(busySkip!.attributes('disabled')).toBeDefined()
    expect(busyDispute!.attributes('disabled')).toBeDefined()
    expect(busySkip!.find('[role="progressbar"]').exists()).toBe(true)
    expect(busyDispute!.text()).toBe('Ajukan keberatan')
  })
})

describe('ScorePillView + FocusPopover', () => {
  const props = () => ({ assessment: card.assessment, progress: tutorTopicProgress(live.gaps) })

  it('renders score and topic progress joined by two spaces with a proportional bar', async () => {
    const w = await mountSuspended(ScorePillView, { props: props() })
    expect(w.get('[data-testid="score-pill-text"]').element.textContent).toBe('78/100  1/3')
    expect(w.get('[data-testid="score-pill-bar"]').attributes('style')).toContain('width: 33.3')
    expect(w.get('[data-testid="score-pill"]').attributes('aria-haspopup')).toBe('dialog')
  })

  it('omits the score part when the assessment has no score', async () => {
    const w = await mountSuspended(ScorePillView, {
      props: { ...props(), assessment: { ...card.assessment, maxScore: null } }
    })
    expect(w.get('[data-testid="score-pill-text"]').element.textContent).toBe('1/3')
  })

  it('opens on hover, stays while moving into the panel, closes 90 ms after leaving both', async () => {
    vi.useFakeTimers()
    const w = await mountSuspended(ScorePillView, { props: props(), attachTo: body() })
    const anchor = w.get('[data-testid="score-pill"]').element.parentElement!
    anchor.dispatchEvent(mouse('pointerenter'))
    await flushPromises()
    const panel = () => body().querySelector('[data-testid="focus-popover"]')
    expect(panel()).not.toBeNull()

    anchor.dispatchEvent(mouse('pointerleave'))
    panel()!.dispatchEvent(mouse('pointerenter'))
    vi.advanceTimersByTime(200)
    await flushPromises()
    expect(panel()).not.toBeNull()

    panel()!.dispatchEvent(mouse('pointerleave'))
    vi.advanceTimersByTime(89)
    await flushPromises()
    expect(panel()).not.toBeNull()
    vi.advanceTimersByTime(2)
    await flushPromises()
    expect(panel()).toBeNull()
    w.unmount()
  })

  it('tap toggles, Escape and outside press close', async () => {
    const w = await mountSuspended(ScorePillView, { props: { assessment: card.assessment, progress: tutorTopicProgress(live.gaps) }, attachTo: body() })
    const pill = w.get('[data-testid="score-pill"]')
    const panel = () => body().querySelector('[data-testid="focus-popover"]')
    await pill.trigger('click')
    expect(panel()).not.toBeNull()
    expect(pill.attributes('aria-expanded')).toBe('true')
    await pill.trigger('click')
    expect(panel()).toBeNull()

    await pill.trigger('click')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(panel()).toBeNull()

    await pill.trigger('click')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(panel()).toBeNull()
    w.unmount()
  })

  it('touch pointerenter does not open (only the tap does)', async () => {
    const w = await mountSuspended(ScorePillView, { props: props(), attachTo: body() })
    w.get('[data-testid="score-pill"]').element.parentElement!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }))
    await flushPromises()
    expect(body().querySelector('[data-testid="focus-popover"]')).toBeNull()
    w.unmount()
  })
})

describe('FocusPopover keyboard access', () => {
  it('moves focus into the labelled panel when opened from the keyboard and returns it on Escape', async () => {
    const w = await mountSuspended(ScorePillView, { props: { assessment: card.assessment, progress: tutorTopicProgress(live.gaps) }, attachTo: body() })
    const pill = w.get('[data-testid="score-pill"]')
    ;(pill.element as HTMLElement).focus()
    await pill.trigger('keydown', { key: 'Enter' })
    await pill.trigger('click')
    await flushPromises()
    const panel = body().querySelector<HTMLElement>('[data-testid="focus-popover"]')!
    expect(panel.getAttribute('aria-labelledby')).toBe('tutor-focus-heading')
    expect(body().querySelector('#tutor-focus-heading')).not.toBeNull()
    expect(document.activeElement).toBe(panel)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(body().querySelector('[data-testid="focus-popover"]')).toBeNull()
    expect(document.activeElement).toBe(pill.element)
    w.unmount()
  })
})

describe('ScorePill actions', () => {
  async function mountPill(skip: () => Promise<TutorGapActionOutcome>, dispute: () => Promise<TutorGapActionOutcome>) {
    const toast = await mountSuspended(AppToastHost, { attachTo: body() })
    const w = await mountSuspended(ScorePill, { props: { card, conversation: live, skip, dispute }, attachTo: body() })
    await w.get('[data-testid="score-pill"]').trigger('click')
    const actionButtons = () => [...body().querySelectorAll<HTMLButtonElement>('[data-testid="focus-actions"] button')]
    return { w, toast, actionButtons }
  }

  it('skips the active checkpoint and toasts a conflict', async () => {
    const skip = vi.fn(async () => 'conflict' as const)
    const { w, toast, actionButtons } = await mountPill(skip, vi.fn())
    actionButtons()[0]!.click()
    await flushPromises()
    expect(skip).toHaveBeenCalledWith('md1-t1-c1')
    expect(body().textContent).toContain('Gap itu baru saja berubah — sudah kami perbarui.')
    w.unmount()
    toast.unmount()
  })

  it('toasts unavailable on infra failure', async () => {
    const { w, toast, actionButtons } = await mountPill(vi.fn(async () => 'unavailable' as const), vi.fn())
    actionButtons()[0]!.click()
    await flushPromises()
    expect(body().textContent).toContain('Tutor sedang tidak bisa dihubungi. Coba lagi ya.')
    w.unmount()
    toast.unmount()
  })

  it('dispute asks for confirmation; cancel does nothing, confirm disputes', async () => {
    const dispute = vi.fn(async () => 'success' as const)
    const { w, toast, actionButtons } = await mountPill(vi.fn(), dispute)
    actionButtons()[1]!.click()
    await flushPromises()
    const dialog = () => body().querySelector('[role="dialog"][aria-modal="true"]')
    expect(dialog()?.textContent).toContain('Kirim gap ini ke dosen?')
    expect(dialog()?.textContent).toContain('Dosen akan meninjau kriteria ini menggantikan tutor.')
    const buttons = () => [...dialog()!.querySelectorAll('button')]
    expect(buttons().map(b => b.textContent?.trim())).toEqual(['Batal', 'Kirim ke dosen'])
    buttons()[0]!.click()
    await flushPromises()
    expect(dialog()).toBeNull()
    expect(dispute).not.toHaveBeenCalled()

    await w.get('[data-testid="score-pill"]').trigger('click')
    if (!body().querySelector('[data-testid="focus-actions"]')) await w.get('[data-testid="score-pill"]').trigger('click')
    actionButtons()[1]!.click()
    await flushPromises()
    buttons()[1]!.click()
    await flushPromises()
    expect(dispute).toHaveBeenCalledWith('md1-t1-c1')
    w.unmount()
    toast.unmount()
  })
})

describe('ScorePill dispute capture', () => {
  it('disputes the checkpoint that was on screen when the dialog opened', async () => {
    const dispute = vi.fn(async () => 'success' as const)
    const w = await mountSuspended(ScorePill, { props: { card, conversation: live, skip: vi.fn(), dispute }, attachTo: body() })
    await w.get('[data-testid="score-pill"]').trigger('click')
    body().querySelectorAll<HTMLButtonElement>('[data-testid="focus-actions"] button')[1]!.click()
    await flushPromises()
    await w.setProps({ conversation: { ...live, gaps: [] } })
    const dialog = body().querySelector('[role="dialog"][aria-modal="true"]')!
    ;[...dialog.querySelectorAll('button')][1]!.click()
    await flushPromises()
    expect(dispute).toHaveBeenCalledWith('md1-t1-c1')
    w.unmount()
  })
})

describe('ConfirmDialog', () => {
  it('Escape cancels', async () => {
    const w = await mountSuspended(ConfirmDialog, {
      props: { open: true, title: 'T', body: 'B', confirmLabel: 'OK', cancelLabel: 'Batal' },
      attachTo: body()
    })
    body().querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(w.emitted('cancel')).toHaveLength(1)
    w.unmount()
  })
})

describe('TutorNavbar', () => {
  it('shows the assessment identity, pill and result link', async () => {
    const w = await mountSuspended(TutorNavbar, {
      props: { agent, card, conversation: live, skip: vi.fn(), dispute: vi.fn() }
    })
    expect(w.get('[data-testid="navbar-primary"]').text()).toBe('Matematika Diskrit 1 · Mendampingi Dr. Rina Kartika')
    expect(w.get('[data-testid="navbar-subtitle"]').text()).toBe('MATHai · UTS')
    expect(w.find('[data-testid="score-pill"]').exists()).toBe(true)
    const link = w.get('[data-testid="assessment-result"]')
    expect(link.attributes('href')).toBe('https://binderlab.app/submissions/c775309c-ebb8-4832-9253-b6602a077c21/result')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
    expect(link.text()).toBe('Hasil Assessment')
  })

  it('falls back to the plain agent identity without a report card', async () => {
    const w = await mountSuspended(TutorNavbar, { props: { agent, card: null } })
    expect(w.get('[data-testid="navbar-primary"]').text()).toBe('MATHai')
    expect(w.find('[data-testid="score-pill"]').exists()).toBe(false)
  })
})

describe('AssessmentResultButton', () => {
  it('renders nothing without a submission id', async () => {
    const w = await mountSuspended(AssessmentResultButton, { props: { card: { ...card, submissionId: '' } } })
    expect(w.find('a').exists()).toBe(false)
  })
})
