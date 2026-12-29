import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { ProjectDetail } from "@/lib/types";

/** Loads one project, and again on `reload` without clearing what is on screen. */
export function useProject(name: string): { detail: ProjectDetail | null; failed: boolean; reload: () => void } {
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    api.project(name)
      .then((d) => { if (alive) { setDetail(d); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [name, version]);

  return { detail, failed, reload: useCallback(() => setVersion((v) => v + 1), []) };
}
