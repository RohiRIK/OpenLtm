"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Check, X } from "lucide-react";
import { fieldClass, Note, Panel, Section } from "@/components/Page";
import { Button } from "@/components/ui/button";
import type { SettingsModels } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  settings: Record<string, string>;
  models: SettingsModels;
  onSave: (settings: Record<string, string>) => Promise<void>;
  saving: boolean;
}

type KeyState = "idle" | "verifying" | "valid" | "invalid";

interface ProviderMeta {
  id: string;
  label: string;
  apiKeyLabel: string;
  apiKeyKey: string | null;
  baseUrlKey?: string;
  embedModelKey?: string;
  llmModelKey?: string;
}

const PROVIDERS: ProviderMeta[] = [
  { id: "gemini", label: "Google Gemini", apiKeyLabel: "Gemini key", apiKeyKey: "ltm.gemini.apiKey", embedModelKey: "ltm.gemini.embedModel", llmModelKey: "ltm.gemini.llmModel" },
  { id: "openai", label: "OpenAI", apiKeyLabel: "OpenAI key", apiKeyKey: "ltm.openai.apiKey", embedModelKey: "ltm.openai.embedModel", llmModelKey: "ltm.openai.llmModel" },
  { id: "anthropic", label: "Anthropic", apiKeyLabel: "Anthropic key", apiKeyKey: "ltm.anthropic.apiKey", llmModelKey: "ltm.anthropic.llmModel" },
  { id: "cohere", label: "Cohere", apiKeyLabel: "Cohere key", apiKeyKey: "ltm.cohere.apiKey", embedModelKey: "ltm.cohere.embedModel", llmModelKey: "ltm.cohere.llmModel" },
  { id: "openrouter", label: "OpenRouter", apiKeyLabel: "OpenRouter key", apiKeyKey: "ltm.openrouter.apiKey", embedModelKey: "ltm.openrouter.embedModel", llmModelKey: "ltm.openrouter.llmModel" },
  { id: "ollama", label: "Ollama (on this computer)", apiKeyLabel: "Address", apiKeyKey: null, baseUrlKey: "ltm.ollama.baseUrl", embedModelKey: "ltm.ollama.embedModel", llmModelKey: "ltm.ollama.llmModel" },
  { id: "llamacpp", label: "llama.cpp (on this computer)", apiKeyLabel: "Address", apiKeyKey: null, baseUrlKey: "ltm.llamacpp.baseUrl", embedModelKey: "ltm.llamacpp.embedModel" },
];

const providerName = (id: string): string => PROVIDERS.find((p) => p.id === id)?.label ?? id;

function VerifyStatus({ state }: { state: KeyState }) {
  if (state === "idle") return null;
  const [Icon, text] = {
    verifying: [Loader2, "Checking…"] as const,
    valid: [Check, "Connected"] as const,
    invalid: [X, "This key does not work"] as const,
  }[state];
  return (
    <span role="status" className={cn("flex items-center gap-1.5 text-sm", state === "invalid" ? "text-destructive" : "text-[var(--text-muted)]")}>
      <Icon aria-hidden className={cn("h-4 w-4", state === "verifying" && "animate-spin", state === "valid" && "text-[var(--accent)]")} />
      {text}
    </span>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm">{label}</span>
      {children}
      {note && <span className="mt-1.5 block text-xs text-[var(--text-muted)]">{note}</span>}
    </label>
  );
}

function Select({ value, options, disabled, placeholder, name = (v) => v, onChange }: {
  value: string;
  options: string[];
  disabled?: boolean;
  placeholder: string;
  name?: (value: string) => string;
  onChange: (value: string) => void;
}) {
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
      <option value="" disabled>{placeholder}</option>
      {/* A saved value that the list lacks still has to show. */}
      {value && !options.includes(value) && <option value={value}>{name(value)}</option>}
      {options.map((o) => <option key={o} value={o}>{name(o)}</option>)}
    </select>
  );
}

function ProviderCard({ meta, draft, models, keyState, embeds, writes, onChange, onVerify }: {
  meta: ProviderMeta;
  draft: Record<string, string>;
  models: SettingsModels;
  keyState: KeyState;
  /** Whether this provider is chosen for search, and for reading and writing. */
  embeds: boolean;
  writes: boolean;
  onChange: (key: string, value: string) => void;
  onVerify: () => void;
}) {
  const isLocal = meta.apiKeyKey === null;
  const ready = isLocal || keyState === "valid";
  const keyField = meta.apiKeyKey ?? meta.baseUrlKey!;
  const keyValue = draft[keyField] ?? "";
  const placeholder = ready ? "Choose a model" : "Add a working key first";

  return (
    <Panel className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{meta.label}</h3>
        {!isLocal && <VerifyStatus state={keyState} />}
      </div>
      <Field label={meta.apiKeyLabel}>
        <input
          type={isLocal ? "text" : "password"}
          autoComplete="off"
          value={keyValue}
          onChange={(e) => onChange(keyField, e.target.value)}
          // Stored keys arrive masked ("••••abcd"); select it so typing replaces it.
          // The server ignores masked values on save, so an unchanged mask keeps the stored key.
          onFocus={(e) => { if (keyValue.includes("•")) e.currentTarget.select(); }}
          onBlur={() => { if (!isLocal && keyValue && keyState === "idle") onVerify(); }}
          onPaste={() => { if (!isLocal) setTimeout(onVerify, 50); }}
          placeholder={meta.id === "llamacpp" ? "http://127.0.0.1:8080" : isLocal ? "http://localhost:11434" : "Paste your key"}
          className={fieldClass}
        />
      </Field>
      {embeds && meta.embedModelKey && (
        <Field label="Search model">
          <Select
            value={draft[meta.embedModelKey] ?? ""}
            options={models.embedModels?.[meta.id] ?? []}
            disabled={!ready}
            placeholder={placeholder}
            onChange={(v) => onChange(meta.embedModelKey!, v)}
          />
        </Field>
      )}
      {writes && meta.llmModelKey && (
        <Field label="Language model">
          <Select
            value={draft[meta.llmModelKey] ?? ""}
            options={models.llmModels?.[meta.id] ?? []}
            disabled={!ready}
            placeholder={placeholder}
            onChange={(v) => onChange(meta.llmModelKey!, v)}
          />
        </Field>
      )}
    </Panel>
  );
}

const CLEANUP_FIELDS = [
  { key: "ltm.janitor.intervalMinutes", label: "Clean up every (minutes)", note: "0 turns the timer off. A change applies the next time this app starts.", placeholder: "0" },
  { key: "ltm.promote.minImportance", label: "Suggest from importance", note: "Notes below this importance, from 1 to 5, are not suggested in the Inbox.", placeholder: "3" },
  { key: "ltm.promote.autoAcceptDays", label: "Keep suggestions without review after (days)", note: "0 means every suggestion waits for you.", placeholder: "0" },
];

export default function SettingsForm({ settings, models, onSave, saving }: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({ ...settings });
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const [keyStates, setKeyStates] = useState<Record<string, KeyState>>({});
  const [liveModels, setLiveModels] = useState<Record<string, { embedModels: string[]; llmModels: string[] }>>({});
  const draftRef = useRef<Record<string, string>>(draft);
  const initialized = useRef(false);

  useEffect(() => {
    if (!initialized.current && Object.keys(settings).length > 0) {
      initialized.current = true;
      setDraft(settings);
      draftRef.current = settings;
      for (const meta of PROVIDERS) {
        if (!meta.apiKeyKey) continue;
        const storedKey = settings[meta.apiKeyKey] ?? "";
        if (storedKey.length >= 4) verifyProvider(meta.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const handleChange = (key: string, value: string) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      draftRef.current = next;
      return next;
    });
    setDirty(true);
    setResult(null);
  };

  const handleKeyChange = (providerId: string, key: string, value: string) => {
    handleChange(key, value);
    setKeyStates((prev) => ({ ...prev, [providerId]: "idle" }));
  };

  const verifyProvider = async (providerId: string) => {
    const meta = PROVIDERS.find((p) => p.id === providerId);
    if (!meta || !meta.apiKeyKey) return;
    const key = draftRef.current[meta.apiKeyKey] ?? "";
    if (key.length < 4) {
      setKeyStates((prev) => ({ ...prev, [providerId]: "invalid" }));
      return;
    }
    setKeyStates((prev) => ({ ...prev, [providerId]: "verifying" }));
    try {
      const res = await fetch("/api/settings/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, key }),
      });
      const result = (await res.json()) as {
        ok: boolean;
        error?: string;
        embedModels?: string[];
        llmModels?: string[];
      };
      setKeyStates((prev) => ({ ...prev, [providerId]: result.ok ? "valid" : "invalid" }));
      if (result.ok && (result.embedModels?.length || result.llmModels?.length)) {
        setLiveModels((prev) => ({
          ...prev,
          [providerId]: {
            embedModels: result.embedModels ?? [],
            llmModels: result.llmModels ?? [],
          },
        }));
      }
    } catch {
      setKeyStates((prev) => ({ ...prev, [providerId]: "invalid" }));
    }
  };

  const handleSave = async () => {
    try {
      await onSave(draft);
      setDirty(false);
      setResult("saved");
    } catch {
      setResult("failed");
    }
  };

  const embedProvider = draft["ltm.embed.provider"] ?? "";
  const llmProvider = draft["ltm.llm.provider"] ?? "";
  const activeProviders = PROVIDERS.filter((p) => p.id === embedProvider || p.id === llmProvider);

  return (
    <div className="space-y-8">
      <Section title="AI models" note="One provider can do both jobs, or you can split them.">
        <div className="space-y-3">
          <Panel className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Search by meaning" note="Finds memories that mean the same in other words.">
              <Select
                value={embedProvider}
                options={models.embeddingProviders}
                placeholder="Choose a provider"
                name={providerName}
                onChange={(v) => handleChange("ltm.embed.provider", v)}
              />
            </Field>
            <Field label="Reading and writing" note="Links memories and compares duplicates.">
              <Select
                value={llmProvider}
                options={models.llmProviders}
                placeholder="Choose a provider"
                name={providerName}
                onChange={(v) => handleChange("ltm.llm.provider", v)}
              />
            </Field>
          </Panel>
          {activeProviders.map((meta) => {
            const live = liveModels[meta.id];
            return (
              <ProviderCard
                key={meta.id}
                meta={meta}
                draft={draft}
                models={{
                  ...models,
                  embedModels: { ...models.embedModels, ...(live?.embedModels.length ? { [meta.id]: live.embedModels } : {}) },
                  llmModels: { ...models.llmModels, ...(live?.llmModels.length ? { [meta.id]: live.llmModels } : {}) },
                }}
                keyState={keyStates[meta.id] ?? "idle"}
                embeds={meta.id === embedProvider}
                writes={meta.id === llmProvider}
                onChange={(key, value) => handleKeyChange(meta.id, key, value)}
                onVerify={() => void verifyProvider(meta.id)}
              />
            );
          })}
        </div>
      </Section>

      <Section title="Automatic cleanup" note="Cleanup retires unused memories, suggests new ones and looks for duplicates.">
        <Panel className="space-y-4 p-5">
          {CLEANUP_FIELDS.map(({ key, label, note, placeholder }) => (
            <Field key={key} label={label} note={note}>
              <input
                inputMode="numeric"
                value={draft[key] ?? ""}
                onChange={(e) => handleChange(key, e.target.value)}
                placeholder={placeholder}
                className={fieldClass}
              />
            </Field>
          ))}
        </Panel>
      </Section>

      {/* Stays in view while there is something to save. */}
      <div className={cn("flex items-center gap-4", dirty && "sticky bottom-0 bg-[var(--bg-primary)] py-3")}>
        <Button disabled={!dirty || saving} onClick={() => void handleSave()}>{saving ? "Saving…" : "Save changes"}</Button>
        {result && <Note alert={result === "failed"}>{result === "failed" ? "Could not save. Try again." : "Saved."}</Note>}
      </div>
    </div>
  );
}
