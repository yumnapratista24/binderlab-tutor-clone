export interface HistoryMessage {
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  status: "COMPLETE" | "PENDING" | "FAILED";
}

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

/**
 * Build a trimmed message array for the LLM.
 *
 * `systemPrompt` is accepted for call-site symmetry but forwarded to
 * `ChatParams.system` by the caller — it is NOT embedded in the
 * returned array.
 *
 * Trim rules (in order):
 *   1. Drop FAILED and SYSTEM entries (failures shouldn't pollute
 *      context; system messages have a separate dedicated field).
 *   2. Map remaining rows to lowercase `user` / `assistant` roles.
 *   3. Keep at most `maxMessages - 1` history rows (leave room for
 *      the new user message).
 *   4. Drop oldest rows until total content length is within
 *      `maxChars`. The new user message is always kept, even if
 *      it alone exceeds `maxChars`.
 */
export function buildContext(
  systemPrompt: string | null | undefined,
  history: HistoryMessage[],
  newUserContent: string,
  opts: { maxMessages: number; maxChars: number },
): ChatMessage[] {
  const { maxMessages, maxChars } = opts;

  // 1 + 2. Filter and remap
  const filtered: ChatMessage[] = history
    .filter((m) => m.status !== "FAILED" && m.role !== "SYSTEM")
    .map((m) => ({
      role: m.role === "USER" ? "user" : "assistant",
      content: m.content,
    }));

  const newUserMsg: ChatMessage = {
    role: "user",
    content: newUserContent,
  };

  // 3. Trim to maxMessages - 1
  const maxHistory = Math.max(0, maxMessages - 1);
  let trimmed =
    filtered.length > maxHistory ? filtered.slice(filtered.length - maxHistory) : filtered;

  // 4. Trim oldest until total content length is within maxChars
  //    (always keep the new user message)
  while (trimmed.length > 0) {
    const totalChars =
      trimmed.reduce((sum, m) => sum + m.content.length, 0) + newUserContent.length;
    if (totalChars <= maxChars) break;
    trimmed = trimmed.slice(1);
  }

  // systemPrompt is intentionally NOT in the returned array — it
  // goes to the provider's `system` field. Accepting it as an arg
  // keeps the call site readable.
  void systemPrompt;
  return [...trimmed, newUserMsg];
}
