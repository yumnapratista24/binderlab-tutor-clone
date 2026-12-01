export function safeAdminNext(next: unknown, fallback = '/admin'): string {
  const raw = Array.isArray(next) ? next[0] : next
  if (typeof raw !== 'string') return fallback
  if (raw !== '/admin' && !raw.startsWith('/admin/')) return fallback
  if (raw.startsWith('/admin/login')) return fallback
  return raw
}

export const ADMIN_NAV = [
  { to: '/admin/tutors', key: 'admin.nav.tutors' },
  { to: '/admin/llm-profiles', key: 'admin.nav.llm' },
  { to: '/admin/agent', key: 'admin.nav.agent' },
  { to: '/admin/students', key: 'admin.nav.students' },
  { to: '/admin/stats', key: 'admin.nav.stats' }
] as const

export function adminObserverPath(classTutorId: string, groupKey: string, conversationId?: string): string {
  const base = `/admin/tutors/${encodeURIComponent(classTutorId)}/${encodeURIComponent(groupKey)}`
  return conversationId ? `${base}/${encodeURIComponent(conversationId)}` : base
}
