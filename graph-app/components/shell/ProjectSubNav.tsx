"use client";

/** The pages of one project, as a row of tabs above its content. */

import Link from "next/link";
import { usePathname, useParams } from "next/navigation";
import {
  LayoutDashboard,
  ListTree,
  History,
  Share2,
  HeartPulse,
} from "lucide-react";
import ProjectSwitcher from "@/components/shell/ProjectSwitcher";
import { cn } from "@/lib/utils";

interface SubNavItem {
  href: (projectName: string) => string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Exact path or prefix match. */
  match: (pathname: string) => boolean;
}

const ITEMS: SubNavItem[] = [
  {
    href: (n) => `/projects/${encodeURIComponent(n)}`,
    label: "Overview",
    icon: LayoutDashboard,
    match: (p) => /^\/projects\/[^/]+\/?$/.test(p),
  },
  {
    href: (n) => `/projects/${encodeURIComponent(n)}/memories`,
    label: "Memories",
    icon: ListTree,
    match: (p) => /^\/projects\/[^/]+\/memories/.test(p),
  },
  {
    href: (n) => `/projects/${encodeURIComponent(n)}/timeline`,
    label: "Timeline",
    icon: History,
    match: (p) => /^\/projects\/[^/]+\/timeline/.test(p),
  },
  {
    href: (n) => `/projects/${encodeURIComponent(n)}/connections`,
    label: "Connections",
    icon: Share2,
    match: (p) => /^\/projects\/[^/]+\/connections/.test(p),
  },
  {
    href: (n) => `/projects/${encodeURIComponent(n)}/health`,
    label: "Health",
    icon: HeartPulse,
    match: (p) => /^\/projects\/[^/]+\/health/.test(p),
  },
];

export default function ProjectSubNav() {
  const pathname = usePathname() || "";
  const params = useParams<{ name: string }>();
  const projectName = params?.name ? decodeURIComponent(params.name) : "";

  if (!projectName) return null;

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 py-2">
      <ProjectSwitcher current={projectName} />
      <nav aria-label="Project pages" className="flex min-w-0 gap-1 overflow-x-auto">
        {ITEMS.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={label}
              href={href(projectName)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-sm transition-colors",
                active
                  ? "bg-[var(--bg-tertiary)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
