"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { shortName } from "@/lib/words";

/** Moves to another project and stays on the same page of it. */
export default function ProjectSwitcher({ current }: { current: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [projects, setProjects] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    // Without the list, the current project still shows.
    api.projectHealth().then((all) => { if (alive) setProjects(all.map((p) => p.project).sort()); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  function open(project: string): void {
    const page = pathname.split("/")[3];
    router.push(["/projects", encodeURIComponent(project), page].filter(Boolean).join("/"));
  }

  return (
    <select
      aria-label="Project"
      value={current}
      onChange={(e) => open(e.target.value)}
      className="h-8 max-w-44 shrink-0 cursor-pointer truncate rounded-lg bg-transparent px-2 text-sm font-medium outline-none hover:bg-[var(--bg-tertiary)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      {[...new Set([current, ...projects])].map((p) => <option key={p} value={p} title={p}>{shortName(p)}</option>)}
    </select>
  );
}
