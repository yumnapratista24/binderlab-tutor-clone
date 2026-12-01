export const DEFAULT_BINDERLAB_WEB_BASE_URL = 'https://binderlab.app'

export function tutorSubmissionResultUrl(submissionId: string, baseUrl?: string | null): string {
  const base = baseUrl && baseUrl.trim() !== '' ? baseUrl : DEFAULT_BINDERLAB_WEB_BASE_URL
  return `${base}/submissions/${submissionId}/result`
}
