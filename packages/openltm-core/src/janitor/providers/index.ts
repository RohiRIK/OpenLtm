/**
 * index.ts — The single place that resolves the configured LLM provider.
 * Used by the janitor's dedup verdicts, relation classification and extraction,
 * so every LLM call honours the same setting and talks to the right host.
 */
import { getSetting } from "../../shared-db.js";
import { anthropicLLM } from "./anthropic.js";
import { cohereLLM } from "./cohere.js";
import { geminiLLM } from "./gemini.js";
import { ollamaLLM } from "./ollama.js";
import { openaiLLM } from "./openai.js";
import { openrouterLLM } from "./openrouter.js";
import { SETTING_KEYS, getDefault, type LLMProvider } from "./types.js";

const LLM_PROVIDERS: Record<string, LLMProvider> = {
  anthropic: anthropicLLM,
  cohere: cohereLLM,
  gemini: geminiLLM,
  ollama: ollamaLLM,
  openai: openaiLLM,
  openrouter: openrouterLLM,
};

/** The configured LLM provider name: LTM_LLM_PROVIDER > setting > default. */
export function configuredLlmProvider(): string {
  const env = process.env.LTM_LLM_PROVIDER?.trim().toLowerCase();
  return env || getSetting(SETTING_KEYS.LLM_PROVIDER) || getDefault(SETTING_KEYS.LLM_PROVIDER);
}

/** Resolve an LLM provider by name, or the configured one. Throws on an unknown name. */
export function getLLMProvider(name: string = configuredLlmProvider()): LLMProvider {
  const provider = Object.hasOwn(LLM_PROVIDERS, name) ? LLM_PROVIDERS[name] : undefined;
  if (!provider) throw new Error(`Unknown LLM provider: ${name}`);
  return provider;
}
