import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { computeGolden } from '../tests/server/golden/compute'

const HERE = dirname(fileURLToPath(import.meta.url))
const BE = resolve(process.argv[2] ?? join(HERE, '../../binderr_be'))
const tutor = (name: string) => import(join(BE, 'src/lib/tutor', `${name}.ts`))

function dmConstants() {
  const source = readFileSync(join(BE, 'src/lib/v3/services/AgentContextService.ts'), 'utf8')
  const grab = (start: string, end: string) => {
    const i = source.indexOf(start)
    if (i < 0) throw new Error(`missing ${start}`)
    return source.slice(i, source.indexOf(end, i) + end.length)
  }
  const code = [
    grab('export const REPLY_FORMATTING_LINE =', "';"),
    grab('export const PLATFORM_CONTENT_POLICY_LINE =', "';"),
    grab('export function currentTimeLine(', '\n}\n')
  ].join('\n')
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const mod: Record<string, any> = {}
  new Function('exports', js)(mod)
  return mod as any
}

async function main() {
  const golden = computeGolden(
    {
      policy: await tutor('tutorPolicy'),
      promptTier: await tutor('tutorPromptTier'),
      conversationState: await tutor('tutorConversationState'),
      verification: await tutor('tutorVerification'),
      nextTopic: await tutor('tutorNextTopic'),
      judge: await tutor('tutorJudge'),
      verbatim: await tutor('tutorVerbatim'),
      turn: await tutor('tutorTurn')
    },
    dmConstants()
  )
  const out = join(HERE, '../tests/fixtures/golden/binderr_be-strings.json')
  writeFileSync(out, JSON.stringify({ source: 'binderr_be', generatedAt: new Date().toISOString(), ...golden }, null, 2) + '\n')
  console.log(`wrote ${out}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
