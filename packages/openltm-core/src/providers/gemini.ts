/**
 * providers/gemini.ts — Gemini embedding provider (EmbeddingProvider interface).
 */
import type { EmbeddingProvider, EmbeddingProviderName, EmbeddingConfig } from "./embeddingProvider.js";

/** Vector size requested from Gemini, whose own default is 3072. */
export const GEMINI_EMBED_DIM = 768;
const DEFAULT_MODEL = "gemini-embedding-2";

export class GeminiProvider implements EmbeddingProvider {
  readonly name: EmbeddingProviderName = "gemini";
  readonly model: string;
  readonly dim = GEMINI_EMBED_DIM;

  private apiKey: string;

  constructor(config: Partial<EmbeddingConfig>) {
    this.model = config.model && config.model !== "text-embedding-004" ? config.model : DEFAULT_MODEL; // 004 was shut down
    this.apiKey = config.apiKey ?? process.env["GEMINI_API_KEY"] ?? "";
  }

  async available(): Promise<boolean> {
    return this.apiKey.length > 0;
  }

  async generate(text: string): Promise<Float32Array | null> {
    if (!this.apiKey) return null;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:embedContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify({ model: `models/${this.model}`, content: { parts: [{ text }] }, outputDimensionality: this.dim }),
    });
    if (!res.ok) return null;
    const json = await res.json() as { embedding?: { values?: number[] } };
    const values = json?.embedding?.values;
    if (!values) return null;
    return new Float32Array(values);
  }
}
