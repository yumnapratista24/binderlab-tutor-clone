import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { computeGolden, GOLDEN_NOW, GOLDEN_PERSONA } from './compute'
import * as policy from '@/lib/tutor/tutorPolicy'
import * as promptTier from '@/lib/tutor/tutorPromptTier'
import * as conversationState from '@/lib/tutor/tutorConversationState'
import * as verification from '@/lib/tutor/tutorVerification'
import * as nextTopic from '@/lib/tutor/tutorNextTopic'
import * as judge from '@/lib/tutor/tutorJudge'
import * as verbatim from '@/lib/tutor/tutorVerbatim'
import * as turn from '@/lib/tutor/tutorTurn'
import { buildDmSystem, currentTimeLine, PLATFORM_CONTENT_POLICY_LINE, REPLY_FORMATTING_LINE } from '@/lib/ai/promptTiers'
import { CONTEXT_MAX_CHARS, CONTEXT_MAX_MESSAGES, SIDE_CALL_MAX_TOKENS } from '@/services/tutor/TutorTurnService'

const golden = JSON.parse(readFileSync(join(__dirname, '../../fixtures/golden/binderr_be-strings.json'), 'utf8'))
const ours = computeGolden(
  { policy, promptTier, conversationState, verification, nextTopic, judge, verbatim, turn },
  { REPLY_FORMATTING_LINE, PLATFORM_CONTENT_POLICY_LINE, currentTimeLine }
) as Record<string, Record<string, unknown>>

describe('golden strings vs binderr_be (byte-identical)', () => {
  for (const section of ['messages', 'prompt'] as const) {
    for (const key of Object.keys(golden[section])) {
      it(`${section}.${key}`, () => {
        expect(ours[section]![key]).toEqual(golden[section][key])
      })
    }
  }

  it('buildDmSystem reproduces binderr_be minus the memory tier', () => {
    const tiers = promptTier.buildTutorStaticTiers({ classLabel: 'Fisika 10A', closeLoopQVerification: true, challengeEnabled: true })
    const dm = buildDmSystem(
      { soul: GOLDEN_PERSONA, selfNicknames: [], timezone: 'Asia/Jakarta', fixedTiers: tiers, tailAppend: golden.prompt.gapBlocks.working_probe },
      GOLDEN_NOW
    )
    expect(dm.system).toBe(golden.prompt.dmSystem)
    expect(dm.volatileTail).toBe(golden.prompt.dmVolatileTail)
    expect(dm.system).not.toContain('# Memory tools')
  })

  it('buildDmSystem leaves the time line out when no timezone is set, and ignores blank tiers', () => {
    const dm = buildDmSystem({ soul: GOLDEN_PERSONA, timezone: null, fixedTiers: ['  '], tailAppend: '# STATUS GAP' })
    expect(dm.volatileTail).toBe('# STATUS GAP')
    expect(dm.system).toBe([REPLY_FORMATTING_LINE, PLATFORM_CONTENT_POLICY_LINE, GOLDEN_PERSONA].join('\n\n'))
  })

  it('keeps the context and side-call limits', () => {
    expect([CONTEXT_MAX_MESSAGES, CONTEXT_MAX_CHARS, SIDE_CALL_MAX_TOKENS]).toEqual([20, 40_000, 512])
  })
})
