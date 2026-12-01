export const TRANSCRIPT_PAGE_SIZE = 50
export const TRANSCRIPT_TABS = ['transcript', 'status', 'events', 'calls'] as const
export type TranscriptTab = (typeof TRANSCRIPT_TABS)[number]
