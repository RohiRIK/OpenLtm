"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface Props {
  showClusters: boolean;
  onToggle: (val: boolean) => void;
  onRecomputed: () => void;
}

export default function ClusterControls({ showClusters, onToggle, onRecomputed }: Props) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  async function recompute(): Promise<void> {
    setState("working");
    try {
      await api.recomputeClusters();
      onRecomputed();
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showClusters}
            onChange={(e) => onToggle(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Outline similar memories
        </label>
        <Button variant="secondary" size="sm" className="h-7" disabled={state === "working"} onClick={() => void recompute()}>
          {state === "working" ? "Working…" : "Recompute"}
        </Button>
      </div>
      {state === "failed" && <p className="text-xs text-destructive">Could not recompute the groups. Try again.</p>}
    </div>
  );
}
