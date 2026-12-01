import { APIConnectionTimeoutError } from "openai";

export type ChatMessageRole = "user" | "assistant" | "system";

export interface ChatMessage {
  role: ChatMessageRole;
  content: string;
}

export interface ChatParams {
  model: string;
  system?: string | null;
  systemTail?: string | null;
  messages: ChatMessage[];
  webSearch?: boolean;
  maxTokens?: number;
  reasoningEffort?: string | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export function requestBound(
  params: Pick<ChatParams, "timeoutMs" | "signal">,
): { timeout?: number; maxRetries: 0; signal?: AbortSignal } | undefined {
  if (!params.timeoutMs && !params.signal) return undefined;
  return {
    maxRetries: 0,
    ...(params.timeoutMs ? { timeout: params.timeoutMs } : {}),
    ...(params.signal ? { signal: params.signal } : {}),
  };
}

export function joinSystem(
  params: Pick<ChatParams, "system" | "systemTail">,
): string | undefined {
  const parts = [params.system, params.systemTail].filter(
    (part): part is string => !!part && part.length > 0,
  );
  return parts.length > 0 ? parts.join("\n\n") : undefined;
}

export interface ChatUsage {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  cachedInputTokens?: number;
  reasoningTokens?: number;
  costUsd?: number;
  upstreamProvider?: string;
}

export interface ChatResult {
  text: string;
  usage?: ChatUsage;
  finishReason?: string | null;
}

export type StreamDelta =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | {
      type: "done";
      usage?: ChatResult["usage"];
      stopReason?: string;
    };

export interface LlmProvider {
  validateKey(model: string): Promise<boolean>;
  chat(params: ChatParams): Promise<ChatResult>;
  chatStream(params: ChatParams): AsyncIterable<StreamDelta>;
}

export type ProviderErrorKind =
  | "auth"
  | "rate_limit"
  | "bad_request"
  | "upstream"
  | "timeout"
  | "billing";

export class ProviderError extends Error {
  constructor(
    public kind: ProviderErrorKind,
    message: string,
    public status?: number
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export function providerErrorFromHttp(e: any): ProviderError {
  const rawStatus = e?.status ?? e?.response?.status ?? e?.code;
  const status = typeof rawStatus === "number" ? rawStatus : typeof rawStatus === "string" && /^\d{3}$/.test(rawStatus) ? Number(rawStatus) : undefined;
  if (status === 403 && /moderat/i.test(String(e?.message ?? ""))) return new ProviderError("bad_request", e?.message ?? "Bad request", status);
  if (status === 401 || status === 403) return new ProviderError("auth", "Invalid or expired API key", status);
  if (status === 402) return new ProviderError("auth", "insufficient credits", status);
  if (status === 429) return new ProviderError("rate_limit", "Provider rate limit", status);
  if (status === 400) return new ProviderError("bad_request", e?.message ?? "Bad request", status);
  if (e instanceof APIConnectionTimeoutError) return new ProviderError("timeout", e?.message ?? "Provider timeout", status);
  return new ProviderError("upstream", e?.message ?? "Provider error", status);
}

const PROVIDER_ERROR_STATUS: Record<ProviderErrorKind, number> = {
  auth: 422,
  rate_limit: 429,
  bad_request: 502,
  upstream: 502,
  timeout: 504,
  billing: 402,
};

export function providerErrorStatus(kind: ProviderErrorKind | string): number {
  return PROVIDER_ERROR_STATUS[kind as ProviderErrorKind] ?? 502;
}
