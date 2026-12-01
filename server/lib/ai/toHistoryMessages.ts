import type { HistoryMessage } from "./buildContext";

export const PROMPT_CONTENT_KEY = "promptContent";

export interface PersistedAgentMessage {
  role: string;
  content: string | null;
  status: string;
  metadata?: unknown;
}

export function toHistoryMessages(rows: PersistedAgentMessage[]): HistoryMessage[] {
  return rows.map((row) => {
    const promptContent = (row.metadata as Record<string, unknown> | null | undefined)?.[PROMPT_CONTENT_KEY];
    const content = typeof promptContent === "string" ? promptContent : (row.content ?? "");
    return {
      role: row.role as HistoryMessage["role"],
      content,
      status: row.status as HistoryMessage["status"],
    };
  });
}
