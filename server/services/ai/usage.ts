// Pure token-usage arithmetic shared by the reply engines and the usage log. No I/O.

/**
 * What a reply's prompt cost in tokens, for the usage log.
 *
 * With prompt caching on (anthropic.provider.ts), the provider's
 * `inputTokens` counts only the UNCACHED remainder — a turn whose ~5.8k-token
 * prefix hit the cache reports inputTokens≈200 and cacheReadTokens≈5800.
 * Metering only `inputTokens` would therefore under-state a cached turn's
 * prompt by up to ~30×, and inconsistently (misses meter at full size).
 * Summing all three keeps this log meaning what it has always meant — "prompt
 * tokens the provider processed" — across the caching change. Cached reads
 * are cheaper per token at the provider, so this is an upper bound on cost,
 * exactly as the pre-caching numbers were.
 */
/** The token counters a provider hands back. Mirrors `ChatResult["usage"]`. */
export interface UsageCounts {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  /** Server-side web search + fetch calls. Billed per request (see `costMicroUsd`). */
  webSearchRequests?: number;
}

export function meteredInputTokens(usage: UsageCounts | undefined): number {
  return (
    (usage?.inputTokens ?? 0) +
    (usage?.cacheReadTokens ?? 0) +
    (usage?.cacheWriteTokens ?? 0)
  );
}

/**
 * Add two turns' usage together, for a turn that really made two provider
 * calls. Both were billed, so recording only the second under-reports what the
 * owner actually paid.
 *
 * The concrete case is the ceiling retry (`retryOutputTokens`): the first call
 * spends the whole per-reply cap on reasoning and returns nothing, the second
 * runs at the ceiling and answers. Reporting only the second hides the larger
 * of the two on exactly the turns that cost most.
 *
 * `undefined` on either side is "nothing measured", not zero, so two undefined
 * usages stay undefined rather than becoming a row of zeros that looks like a
 * free turn. Every field is summed independently — a cache read on one call
 * and not the other is still a cache read.
 */
export function sumUsage(
  a: UsageCounts | undefined,
  b: UsageCounts | undefined,
): UsageCounts | undefined {
  if (!a) return b;
  if (!b) return a;
  const add = (x?: number, y?: number) => (x == null && y == null ? undefined : (x ?? 0) + (y ?? 0));
  return {
    inputTokens: add(a.inputTokens, b.inputTokens),
    outputTokens: add(a.outputTokens, b.outputTokens),
    cacheReadTokens: add(a.cacheReadTokens, b.cacheReadTokens),
    cacheWriteTokens: add(a.cacheWriteTokens, b.cacheWriteTokens),
    webSearchRequests: add(a.webSearchRequests, b.webSearchRequests),
  };
}

/** The `usage.server_tool_use` counter an Anthropic-protocol response may carry. */
export interface ServerToolUseCounter {
  web_search_requests?: number | null;
  web_fetch_requests?: number | null;
}

/**
 * Web search + fetch requests one Anthropic-protocol response made, for billing
 * (DeepSeek bills both at the same per-request price).
 *
 * Two sources, and we take the LARGER:
 *  - the endpoint's own counter, `usage.server_tool_use`. DeepSeek's docs do not
 *    promise it on `/anthropic`, and a counter sent once as 0 and never updated
 *    would make every search free;
 *  - the `server_tool_use` blocks the model emitted, one per call. We only ever
 *    enable web tools, so every such block is a search or a fetch. This can
 *    count a search that found nothing, which DeepSeek does not bill: it errs
 *    toward charging, never toward a free search.
 *
 * Undefined when the response shows no web tool at all, like the other counters.
 */
export function webSearchRequestsOf(
  counter: ServerToolUseCounter | null | undefined,
  blocksSeen: number,
): number | undefined {
  const searches = counter?.web_search_requests;
  const fetches = counter?.web_fetch_requests;
  const reported =
    typeof searches === "number" || typeof fetches === "number" ? (searches ?? 0) + (fetches ?? 0) : undefined;
  if (reported === undefined && blocksSeen === 0) return undefined;
  return Math.max(reported ?? 0, blocksSeen);
}

/**
 * Characters in what a provider call sends, for estimating a call whose stream died before the
 * provider reported usage. JSON length over-counts a little (keys, quotes), which is the safe side
 * for an estimate that ends up on a bill.
 */
export function promptCharsOf(params: { system?: unknown; systemTail?: unknown; messages?: unknown }): number {
  const size = (value: unknown) =>
    value == null ? 0 : typeof value === "string" ? value.length : JSON.stringify(value).length;
  return size(params.system) + size(params.systemTail) + size(params.messages);
}

/** Roughly four characters per token — the common rule of thumb for mixed English/Indonesian text. */
export const CHARS_PER_TOKEN_ESTIMATE = 4;

/**
 * Usage for a provider call that was made but never reported its own: the stream was cut before
 * its terminal `done`. Recording zero would make a billed call look free.
 */
export function estimateUsage(call: { promptChars: number; outputChars: number }): UsageCounts {
  return {
    inputTokens: Math.ceil(call.promptChars / CHARS_PER_TOKEN_ESTIMATE),
    outputTokens: Math.ceil(call.outputChars / CHARS_PER_TOKEN_ESTIMATE),
  };
}
