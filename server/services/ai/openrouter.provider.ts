import OpenAI from "openai";
import type { ChatParams, ChatResult, ChatUsage, LlmProvider, StreamDelta } from "./types";
import { joinSystem, ProviderError, providerErrorFromHttp, requestBound } from "./types";
import { assertUrlIsSafe, SsrfValidationError } from "@/lib/security/ssrf";
import { pinnedFetch } from "@/lib/security/pinned-fetch";

export const OPENROUTER_DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

const CACHE_CONTROL_PREFIXES = ["anthropic/", "google/"];

export function supportsCacheControl(model: string): boolean {
  return CACHE_CONTROL_PREFIXES.some((prefix) => model.startsWith(prefix));
}

export function normalizeOpenAiError(e: any): ProviderError {
  return providerErrorFromHttp(e);
}

export interface OpenRouterProviderOptions {
  apiKey: string;
  baseUrl?: string;
  referer?: string;
  title?: string;
  allowPrivateBaseUrl?: boolean;
  fetch?: typeof fetch;
}

type SystemContent = string | Array<{ type: "text"; text: string; cache_control?: { type: "ephemeral" } }>;

export class OpenRouterProvider implements LlmProvider {
  private client: OpenAI;
  private readonly baseUrl: string;
  private readonly allowPrivateBaseUrl: boolean;
  private baseUrlSafe?: Promise<void>;

  constructor(options: OpenRouterProviderOptions) {
    this.baseUrl = options.baseUrl || OPENROUTER_DEFAULT_BASE_URL;
    this.allowPrivateBaseUrl = options.allowPrivateBaseUrl === true && process.env.NODE_ENV === "test";
    const defaultHeaders: Record<string, string> = { "X-Title": options.title ?? "binder-tutor" };
    if (options.referer) defaultHeaders["HTTP-Referer"] = options.referer;
    this.client = new OpenAI({
      apiKey: options.apiKey,
      baseURL: this.baseUrl,
      fetch: options.fetch ?? (this.allowPrivateBaseUrl ? globalThis.fetch : pinnedFetch),
      defaultHeaders,
      maxRetries: 0,
    });
  }

  private async assertBaseUrlSafe(): Promise<void> {
    if (this.allowPrivateBaseUrl) return;
    if (!this.baseUrlSafe) {
      this.baseUrlSafe = assertUrlIsSafe(this.baseUrl, { allowedProtocols: ["https:"] }).catch((e) => {
        this.baseUrlSafe = undefined;
        if (e instanceof SsrfValidationError) {
          throw new ProviderError("bad_request", `Refusing to call unsafe baseUrl: ${e.message}`);
        }
        throw e;
      });
    }
    return this.baseUrlSafe;
  }

  async validateKey(model: string): Promise<boolean> {
    await this.assertBaseUrlSafe();
    try {
      await this.client.chat.completions.create(
        { model, messages: [{ role: "user", content: "ping" }], max_tokens: 1 } as any,
        { timeout: 30_000, maxRetries: 0 },
      );
      return true;
    } catch (e: any) {
      if (e instanceof ProviderError) throw e;
      throw normalizeOpenAiError(e);
    }
  }

  buildMessages(params: ChatParams): Array<{ role: string; content: SystemContent }> {
    const messages: Array<{ role: string; content: SystemContent }> = [];
    if (supportsCacheControl(params.model)) {
      const parts: Exclude<SystemContent, string> = [];
      if (params.system) parts.push({ type: "text", text: params.system, cache_control: { type: "ephemeral" } });
      if (params.systemTail) parts.push({ type: "text", text: params.systemTail });
      if (parts.length > 0) messages.push({ role: "system", content: parts });
    } else {
      const system = joinSystem(params);
      if (system) messages.push({ role: "system", content: system });
    }
    for (const m of params.messages) {
      if (m.role === "system") continue;
      messages.push({ role: m.role, content: m.content });
    }
    return messages;
  }

  buildBody(params: ChatParams, stream: boolean): Record<string, unknown> {
    return {
      model: params.model,
      messages: this.buildMessages(params),
      ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
      ...(params.maxTokens ? { max_tokens: params.maxTokens } : {}),
      ...(params.reasoningEffort ? { reasoning: { effort: params.reasoningEffort } } : {}),
      provider: { data_collection: "deny" },
      usage: { include: true },
    };
  }

  async chat(params: ChatParams): Promise<ChatResult> {
    await this.assertBaseUrlSafe();
    try {
      const res: any = await this.client.chat.completions.create(
        this.buildBody(params, false) as any,
        requestBound(params),
      );
      const choice = res.choices?.[0];
      return {
        text: choice?.message?.content ?? "",
        usage: usageOf(res.usage, res.provider),
        finishReason: choice?.finish_reason ?? null,
      };
    } catch (e: any) {
      if (e instanceof ProviderError) throw e;
      throw normalizeOpenAiError(e);
    }
  }

  async *chatStream(params: ChatParams): AsyncIterable<StreamDelta> {
    await this.assertBaseUrlSafe();
    try {
      const stream = await this.client.chat.completions.create(this.buildBody(params, true) as any, requestBound(params));
      let usage: ChatUsage | undefined;
      let upstreamProvider: string | undefined;
      let stopReason: string | undefined;
      for await (const chunk of stream as any) {
        if (typeof chunk?.provider === "string") upstreamProvider = chunk.provider;
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.content) yield { type: "text", text: delta.content };
        const reasoning = delta?.reasoning ?? delta?.reasoning_content;
        if (typeof reasoning === "string" && reasoning) yield { type: "reasoning", text: reasoning };
        const finishReason = chunk.choices?.[0]?.finish_reason;
        if (finishReason) stopReason = finishReason;
        if (chunk.usage) usage = usageOf(chunk.usage, upstreamProvider);
      }
      if (usage && upstreamProvider) usage.upstreamProvider = upstreamProvider;
      yield { type: "done", usage: usage ?? (upstreamProvider ? { upstreamProvider } : undefined), stopReason };
    } catch (e: any) {
      if (e instanceof ProviderError) throw e;
      throw normalizeOpenAiError(e);
    }
  }
}

function usageOf(raw: any, upstreamProvider?: string): ChatUsage | undefined {
  if (!raw) return upstreamProvider ? { upstreamProvider } : undefined;
  const usage: ChatUsage = {
    inputTokens: raw.prompt_tokens ?? undefined,
    outputTokens: raw.completion_tokens ?? undefined,
  };
  const cached = raw.prompt_tokens_details?.cached_tokens;
  if (typeof cached === "number") usage.cachedInputTokens = cached;
  const reasoning = raw.completion_tokens_details?.reasoning_tokens;
  if (typeof reasoning === "number") usage.reasoningTokens = reasoning;
  if (typeof raw.cost === "number") usage.costUsd = raw.cost;
  if (upstreamProvider) usage.upstreamProvider = upstreamProvider;
  return usage;
}
