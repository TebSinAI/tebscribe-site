// The only module that talks to the Claude API (official SDK @anthropic-ai/sdk). The review logic receives an
// object with one method, structured({ purpose, system, user, maxTokens }), so it can be faked in tests or
// swapped for another host.
//
// Settings (see README "Model call settings"):
//   model claude-sonnet-5-5; adaptive thinking; output_config.effort "high"; structured outputs (JSON schema
//   from zod) on every call; server-side refusal fallback (fallbacks: "default", beta header
//   server-side-fallback-2026-07-01); stop_reason checked before content is read; one in-call retry with a
//   doubled max_tokens on "max_tokens"; SDK retries (429/5xx/connection) with maxRetries, then typed errors
//   are classified as retryable or not for the queue's own retry with a cap.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SCHEMAS } from "./schemas.js";

export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
export const EFFORT = "high";
export const MAX_TOKENS = { judge: 24000, solve: 8000, check: 8000 };
const MAX_TOKENS_CEILING = 48000;

export class ClaudeError extends Error {
  constructor(code, message, { retryable = false, pauseUntilTomorrow = false, status } = {}) {
    super(message);
    this.name = "ClaudeError";
    this.code = code;
    this.retryable = retryable;
    this.pauseUntilTomorrow = pauseUntilTomorrow;
    this.status = status;
  }
}

export function classifyError(e) {
  if (e instanceof ClaudeError) return e;
  if (e instanceof Anthropic.RateLimitError) {
    const code = e.error?.error?.details?.error_code;
    if (code === "enforced_spend_limit_reached") return new ClaudeError("spend-cap", "Claude API monthly spend cap reached", { pauseUntilTomorrow: true, status: 429 });
    return new ClaudeError("rate-limited", e.message, { retryable: true, status: 429 });
  }
  if (e instanceof Anthropic.InternalServerError) return new ClaudeError("server", e.message, { retryable: true, status: e.status }); // 500, 503, 504, 529 overloaded
  if (e instanceof Anthropic.APIConnectionError) return new ClaudeError("connection", e.message, { retryable: true }); // includes timeouts
  if (e instanceof Anthropic.AuthenticationError) return new ClaudeError("auth", "Claude API key rejected (401)", { status: 401 });
  if (e instanceof Anthropic.PermissionDeniedError) return new ClaudeError("permission", e.message, { status: 403 });
  if (e instanceof Anthropic.NotFoundError) return new ClaudeError("not-found", e.message, { status: 404 });
  if (e instanceof Anthropic.BadRequestError) return new ClaudeError("bad-request", e.message, { status: 400 });
  if (e instanceof Anthropic.APIError) return new ClaudeError("api", e.message, { retryable: e.status === 408 || e.status === 409, status: e.status });
  return new ClaudeError("unexpected", e && e.message ? e.message : String(e), { retryable: true });
}

export function createClaude({ apiKey, baseURL, model, fetch, maxRetries = 2, timeoutMs = 240_000, effort = EFFORT, client } = {}) {
  const sdk = client || new Anthropic({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
    ...(fetch ? { fetch } : {}),
    maxRetries,
    timeout: timeoutMs,
  });
  const formats = Object.fromEntries(Object.entries(SCHEMAS).map(([k, s]) => [k, betaZodOutputFormat(s)]));

  return {
    model,
    async structured({ purpose, system, user, maxTokens }) {
      const fmt = formats[purpose];
      if (!fmt) throw new ClaudeError("unexpected", `unknown purpose ${purpose}`);
      let max = maxTokens || MAX_TOKENS[purpose];
      for (let attempt = 0; attempt < 2; attempt++) {
        let msg;
        try {
          msg = await sdk.beta.messages.create({
            model,
            max_tokens: max,
            betas: [FALLBACK_BETA],
            fallbacks: "default",
            thinking: { type: "adaptive" },
            output_config: { effort, format: { type: fmt.type, schema: fmt.schema } },
            system,
            messages: [{ role: "user", content: user }],
          });
        } catch (e) {
          throw classifyError(e);
        }
        const meta = {
          model: msg.model,
          stopReason: msg.stop_reason,
          usage: msg.usage ? { input: msg.usage.input_tokens, output: msg.usage.output_tokens } : null,
          fallback: (msg.usage?.iterations || []).some((it) => it.type === "fallback_message"),
          maxTokens: max,
        };
        // Check the stop reason before reading any content.
        if (msg.stop_reason === "refusal") {
          return { ok: false, kind: "refusal", category: msg.stop_details?.category ?? null, meta };
        }
        if (msg.stop_reason === "max_tokens") {
          if (max >= MAX_TOKENS_CEILING) break;
          max = Math.min(max * 2, MAX_TOKENS_CEILING);
          continue;
        }
        const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
        let data;
        try {
          data = fmt.parse(text); // the same zod validation messages.parse() applies
        } catch (e) {
          throw new ClaudeError("bad-output", `structured output did not match the schema: ${String(e.message).slice(0, 300)}`, { retryable: true });
        }
        return { ok: true, data, meta };
      }
      throw new ClaudeError("max-tokens", "output hit max_tokens twice", { retryable: true });
    },
  };
}
