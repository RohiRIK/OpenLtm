import type { ProjectHealthStatus } from "@/lib/types";

export const STATUS: Record<ProjectHealthStatus, { label: string; color: string }> = {
  healthy: { label: "Healthy", color: "#4ade80" },
  needs_attention: { label: "Needs attention", color: "#facc15" },
  neglected: { label: "Neglected", color: "#f87171" },
};
