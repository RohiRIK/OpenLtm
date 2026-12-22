/**
 * utils.ts — Shared helpers for all janitor providers.
 * Eliminates copy-paste of getApiKey / getModel patterns.
 */
import { getSetting } from "../../shared-db.js";
import { getDefault } from "./types.js";

/**
 * Output tokens reserved for reasoning. Current models think before answering and
 * that thinking counts toward the output cap, so a cap sized for the visible
 * answer alone returns empty text. Only generated tokens are billed.
 */
const REASONING_HEADROOM_TOKENS = 4096;

/** Output cap for a visible answer of `answerTokens`, with room to reason. */
export function outputTokenLimit(answerTokens = 1024): number {
  return answerTokens + REASONING_HEADROOM_TOKENS;
}

/**
 * Model IDs their vendor has shut down. Settings saved by an older release may
 * still name one (the UI saved the defaults too); every call to them fails, so
 * they resolve to the current default instead.
 */
const RETIRED_MODELS = new Set([
  "claude-3-5-haiku-20241022",
  "claude-3-5-sonnet-20241022",
  "command-r",
  "command-r-plus",
  "gemini-1.5-flash",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "google/gemini-2.0-flash-001",
  "text-embedding-004",
]);

/** Parse a JSON object from model output, tolerating a markdown code fence. */
export function parseJsonOutput<T>(raw: string): T {
  return JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as T;
}

/** Create a getter for an API key setting, with env-var fallback and missing-key error. */
export function makeApiKeyGetter(
  settingKey: string,
  envVar: string,
  providerName: string,
): () => string {
  return () => {
    const key = getSetting(settingKey) || process.env[envVar] || "";
    if (!key)
      throw new Error(
        `${providerName} API key not configured. Set it in Settings or ${envVar} env var.`,
      );
    return key;
  };
}

/** Create a getter for a model setting; unset or retired models use the default. */
export function makeModelGetter(settingKey: string): () => string {
  return () => {
    const model = getSetting(settingKey);
    return model && !RETIRED_MODELS.has(model) ? model : getDefault(settingKey);
  };
}

/** Build the standard `{ ok: false, error }` result for a failed HTTP response. */
export async function httpErrorResult(
  res: Response,
): Promise<{ ok: false; error: string }> {
  const body = await res.text();
  return { ok: false, error: `${res.status}: ${body}` };
}
