import { http, HttpResponse } from 'msw'

export const MOCK_BOT_ID = 'mathai-bot'
export const GRADED_AT = '2026-09-15T09:00:00Z'
export const OPENED_AT = '2026-09-15T09:01:00Z'
export const MOCK_SUBMISSION_ID = 'c775309c-ebb8-4832-9253-b6602a077c21'

type WeakRef = { question_id: string, question_prompt: string, score: number, criterion_feedback: string }
interface Cp { gapId: string, label: string, descriptor: string, status: string, mastered?: boolean, weakRefs?: WeakRef[] }
interface Topic { id: string, label: string, order: number, miss: string, checkpoints: Cp[] }
interface Scenario {
  assessmentTitle: string
  courseName: string
  classLabel: string
  teacherName: string
  score: number
  maxScore: number
  topics: Topic[]
}

const ref = (qid: string, prompt: string, score: number, fb: string): WeakRef[] => [
  { question_id: qid, question_prompt: prompt, score, criterion_feedback: fb }
]

export const CLASSES: [string, string][] = [
  ['cls-md1', 'Matematika Diskrit 1'],
  ['cls-al', 'Aljabar Linier'],
  ['cls-st', 'Statistika Dasar']
]

export const SCENARIOS: Record<string, Scenario> = {
  'mock-md1': {
    assessmentTitle: 'UTS',
    courseName: 'Matematika Diskrit 1',
    classLabel: 'Matematika Diskrit 1 — Kelas A',
    teacherName: 'Dr. Rina Kartika',
    score: 78,
    maxScore: 100,
    topics: [
      {
        id: 't1',
        label: 'Fungsi Surjektif & Bijektif',
        order: 0,
        miss: 'Lupa membuktikan setiap anggota kodomain punya pasangan.',
        checkpoints: [
          {
            gapId: 'md1-t1-c1',
            label: 'Membuktikan surjektivitas',
            descriptor: 'Menunjukkan setiap elemen kodomain memiliki pra-image yang jelas.',
            status: 'in_progress',
            weakRefs: ref('q3', 'Buktikan f(x)=2x+1 surjektif pada bilangan real.', 1.5, 'Belum menunjukkan pra-image untuk sembarang y.')
          },
          {
            gapId: 'md1-t1-c2',
            label: 'Membedakan injektif vs bijektif',
            descriptor: 'Menjelaskan syarat bijektif = injektif dan surjektif.',
            status: 'open'
          }
        ]
      },
      {
        id: 't2',
        label: 'Tabel Kebenaran',
        order: 1,
        miss: 'Keliru menilai implikasi saat premis bernilai salah.',
        checkpoints: [
          { gapId: 'md1-t2-c1', label: 'Mengisi tabel implikasi', descriptor: 'Menilai p→q benar ketika p salah.', status: 'closed' },
          { gapId: 'md1-t2-c2', label: 'Ekuivalensi logika', descriptor: 'Mengaitkan p→q dengan ¬p∨q.', status: 'closed', mastered: true }
        ]
      },
      {
        id: 't3',
        label: 'Induksi Matematika',
        order: 2,
        miss: 'Langkah induktif belum mengasumsikan P(k) untuk membuktikan P(k+1).',
        checkpoints: [
          { gapId: 'md1-t3-c1', label: 'Basis induksi', descriptor: 'Memverifikasi kasus dasar P(1).', status: 'open' },
          { gapId: 'md1-t3-c2', label: 'Langkah induktif', descriptor: 'Mengasumsikan P(k) lalu menurunkan P(k+1).', status: 'open' }
        ]
      }
    ]
  },
  'mock-al': {
    assessmentTitle: 'Kuis 2',
    courseName: 'Aljabar Linier',
    classLabel: 'Aljabar Linier — Kelas B',
    teacherName: 'Prof. Andi Wijaya',
    score: 64,
    maxScore: 100,
    topics: [
      {
        id: 'al-t1',
        label: 'Ruang Vektor',
        order: 0,
        miss: 'Belum memeriksa aksioma ketertutupan terhadap penjumlahan.',
        checkpoints: [{ gapId: 'al-t1-c1', label: 'Aksioma ruang vektor', descriptor: 'Memeriksa ketertutupan dan elemen identitas.', status: 'open' }]
      },
      {
        id: 'al-t2',
        label: 'Transformasi Linier',
        order: 1,
        miss: 'Keliru menganggap semua fungsi matriks itu linier.',
        checkpoints: [{ gapId: 'al-t2-c1', label: 'Syarat linieritas', descriptor: 'Memenuhi T(u+v)=T(u)+T(v) dan T(cu)=cT(u).', status: 'open' }]
      }
    ]
  },
  'mock-st': {
    assessmentTitle: 'UAS',
    courseName: 'Statistika Dasar',
    classLabel: 'Statistika Dasar — Kelas A',
    teacherName: 'Dr. Sri Handayani',
    score: 88,
    maxScore: 100,
    topics: [
      {
        id: 'st-t1',
        label: 'Distribusi Normal',
        order: 0,
        miss: 'Lupa menstandarkan skor sebelum membaca tabel z.',
        checkpoints: [{ gapId: 'st-t1-c1', label: 'Standardisasi z-score', descriptor: 'Menghitung z=(x−μ)/σ sebelum tabel.', status: 'closed', mastered: true }]
      }
    ]
  }
}

export const scenarioFor = (cid: string) => SCENARIOS[cid] ?? SCENARIOS['mock-md1']!

export function tutorClasses() {
  return CLASSES.map(([id, label]) => ({
    bot_id: MOCK_BOT_ID,
    external_class_id: id,
    class_label: label,
    bot_name: 'MATHai',
    bot_username: 'mathai',
    bot_avatar: null
  }))
}

export function conversations() {
  return [
    { id: 'mock-md1', title: 'UTS · Matematika Diskrit 1', last_message_at: OPENED_AT, unread_count: 1, class_id: 'cls-md1', class_label: 'Matematika Diskrit 1', is_tutor: true },
    { id: 'mock-al', title: 'Kuis 2 · Aljabar Linier', last_message_at: OPENED_AT, unread_count: 0, class_id: 'cls-al', class_label: 'Aljabar Linier', is_tutor: true },
    { id: 'mock-st', title: 'UAS · Statistika Dasar', last_message_at: OPENED_AT, unread_count: 0, class_id: 'cls-st', class_label: 'Statistika Dasar', is_tutor: true }
  ]
}

export function tokenResolution(cid: string) {
  const s = scenarioFor(cid)
  return {
    conversation_id: cid,
    title: `${s.assessmentTitle} · ${s.courseName}`,
    class_label: s.classLabel,
    status: 'active',
    locale: 'id',
    agent: { id: MOCK_BOT_ID, name: 'MATHai', username: 'mathai', avatar: null }
  }
}

export function openingMessage(cid: string) {
  const s = scenarioFor(cid)
  return {
    id: `${cid}-open`,
    conversation_id: cid,
    role: 'ASSISTANT',
    content: `Halo! Hasil ${s.assessmentTitle} untuk ${s.courseName} sudah keluar. Ada beberapa topik yang masih bisa kita perdalam bersama — mau mulai dari mana?`,
    status: 'COMPLETE',
    created_at: OPENED_AT,
    attachments: [],
    metadata: {
      kind: 'binderlab_report_card',
      session_ref: `${cid}-session`,
      submission_id: MOCK_SUBMISSION_ID,
      assessment: {
        title: s.assessmentTitle,
        class_label: s.classLabel,
        course_name: s.courseName,
        teacher_name: s.teacherName,
        graded_at: GRADED_AT,
        score: s.score,
        max_score: s.maxScore
      },
      topics: s.topics.map(t => ({
        topic_id: t.id,
        topic_label: t.label,
        topic_order: t.order,
        checkpoints: t.checkpoints.map(c => ({
          gap_id: c.gapId,
          checkpoint_label: c.label,
          descriptor: c.descriptor,
          student_status: c.mastered ? 'mastered' : 'gap',
          topic_miss_summary: t.miss,
          weak_source_refs: c.weakRefs ?? []
        }))
      }))
    }
  }
}

export function tutorState(cid: string, flip: Record<string, string> = {}) {
  const s = scenarioFor(cid)
  const gaps = s.topics.flatMap(t =>
    t.checkpoints.map(c => ({
      gap_id: c.gapId,
      checkpoint_label: c.label,
      descriptor: c.descriptor,
      status: flip[c.gapId] ?? c.status,
      topic_id: t.id,
      topic_label: t.label,
      topic_order: t.order,
      topic_miss_summary: t.miss,
      weak_source_refs: c.weakRefs ?? []
    }))
  )
  return { status: 'active', gaps }
}

export function nextTopicsMessage(cid: string, id: string, createdAt: string) {
  return {
    id,
    conversation_id: cid,
    role: 'ASSISTANT',
    content: 'Mantap! Mau lanjut ke topik mana?',
    status: 'COMPLETE',
    created_at: createdAt,
    attachments: [],
    metadata: {
      kind: 'tutor_next_topics',
      topics: [
        { topic_id: 't3', topic_label: 'Induksi Matematika', topic_order: 2, checkpoints: [{ gap_id: 'md1-t3-c1', checkpoint_label: 'Basis induksi' }] }
      ]
    }
  }
}

export function ndjsonBody(lines: unknown[], opts: { cut?: boolean } = {}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  const queue = [...lines]
  return new ReadableStream({
    pull(controller) {
      const line = queue.shift()
      if (line !== undefined) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
      else if (opts.cut) controller.error(new TypeError('network connection lost'))
      else controller.close()
    }
  })
}

export function streamReply(text: string, ids = { user: 'srv-user-1', assistant: 'srv-asst-1' }) {
  const half = Math.ceil(text.length / 2)
  return [
    { type: 'heartbeat' },
    { type: 'meta', user_message_id: ids.user, assistant_message_id: ids.assistant },
    { type: 'text', text: text.slice(0, half) },
    { type: 'text', text: text.slice(half) },
    { type: 'done', usage: { inputTokens: 10, outputTokens: 20 } }
  ]
}

const ndjsonHeaders = { 'content-type': 'application/x-ndjson', 'x-response-type': 'stream' }

export function mswHandlers(options: { failAction?: number } = {}) {
  return [
    http.get('*/api/v3/tutors', () => HttpResponse.json(tutorClasses())),
    http.get('*/api/v3/ai-agents/:botId/conversations', () => HttpResponse.json(conversations())),
    http.get('*/api/t/:token', ({ params }) => {
      const cid = String(params.token).split('.')[0]!
      return cid in SCENARIOS
        ? HttpResponse.json(tokenResolution(cid))
        : HttpResponse.json({ message: 'not found', code: 'TOKEN_INVALID' }, { status: 404 })
    }),
    http.get('*/api/v3/ai-agents/conversations/:cid/messages', ({ request, params }) => {
      const q = new URL(request.url).searchParams
      if (q.get('before') || q.get('cursor')) return HttpResponse.json([])
      return HttpResponse.json([openingMessage(String(params.cid))])
    }),
    http.post('*/api/v3/ai-agents/conversations/:cid/messages', () =>
      new HttpResponse(ndjsonBody(streamReply('Baik, kita mulai dari situ.')), { headers: ndjsonHeaders })
    ),
    http.get('*/api/v3/ai-agents/conversations/:cid', ({ params }) =>
      HttpResponse.json({ id: params.cid, bot_id: MOCK_BOT_ID, title: tokenResolution(String(params.cid)).title })
    ),
    http.put('*/api/v3/ai-agents/conversations/:cid/read', () => HttpResponse.json({ last_read_at: OPENED_AT })),
    http.get('*/api/tutoring/tutor-conversation/:cid', ({ params }) => HttpResponse.json(tutorState(String(params.cid)))),
    http.post('*/api/tutoring/tutor-conversation/:cid/gaps/:gapId/:action', ({ params }) => {
      if (options.failAction) return HttpResponse.json({ message: 'gap already terminal' }, { status: options.failAction })
      const terminal = params.action === 'skip' ? 'skipped' : 'disputed'
      return HttpResponse.json(tutorState(String(params.cid), { [String(params.gapId)]: terminal }))
    })
  ]
}
