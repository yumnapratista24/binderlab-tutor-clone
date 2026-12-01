import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import MessageBubble from '~/components/chat/MessageBubble.vue'
import TopicChips from '~/components/tutor/TopicChips.vue'
import { agentMessageFromJson, copyMessage, topicChoices } from '~/lib/tutor/agent-message'
import { openingReportCard } from '~/lib/tutor/message-paging'

const assistant = (metadata?: Record<string, unknown>) =>
  agentMessageFromJson({
    id: 'a1',
    conversation_id: 'c1',
    role: 'ASSISTANT',
    content: 'Ada 2 konsep lagi yang belum kamu kuasai. Mau mulai dari mana dulu?',
    created_at: '2026-11-06T10:00:00Z',
    ...(metadata ? { metadata } : {})
  })

const nextTopics = () => ({
  usage: null,
  kind: 'tutor_next_topics',
  topics: [
    { topic_id: 't-int', topic_label: 'Integral', topic_order: 2, checkpoints: [{ gap_id: 'b1', checkpoint_label: 'CP b1' }] },
    { topic_id: 't-lim', topic_label: 'Limit', topic_order: 3, checkpoints: [{ gap_id: 'c1', checkpoint_label: 'CP c1' }] }
  ]
})

describe('agent message bubble topic chips', () => {
  it('a next-topic reply shows chips that send the topic label', async () => {
    const wrapper = await mountSuspended(MessageBubble, { props: { message: assistant(nextTopics()) } })
    expect(wrapper.findComponent(TopicChips).exists()).toBe(true)
    const chips = wrapper.findAll('[data-testid="topic-chips"] button')
    expect(chips.map(c => c.text())).toEqual(['Integral', 'Limit'])
    await chips[1]!.trigger('click')
    expect(wrapper.emitted('selectTopic')).toEqual([['Limit']])
  })

  it('an ordinary reply shows no chips', async () => {
    const wrapper = await mountSuspended(MessageBubble, { props: { message: assistant({ usage: null }) } })
    expect(wrapper.find('[data-testid="topic-chips"]').exists()).toBe(false)
  })

  it('empty next-topic metadata shows no chips', async () => {
    const wrapper = await mountSuspended(MessageBubble, {
      props: { message: assistant({ kind: 'tutor_next_topics', topics: [] }) }
    })
    expect(wrapper.find('[data-testid="topic-chips"]').exists()).toBe(false)
  })

  it('a next-topic reply never stands in for the opening report card', () => {
    const message = assistant(nextTopics())
    expect(message.reportCard).toBeNull()
    expect(topicChoices(message)).not.toBeNull()
    expect(openingReportCard([message])).toBeNull()
    expect(topicChoices(copyMessage(message, { content: 'x' }))).not.toBeNull()
  })
})
