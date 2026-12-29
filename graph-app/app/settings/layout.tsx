"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Page } from "@/components/Page";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/settings", label: "General" },
  { href: "/settings/behavior", label: "Behavior" },
  { href: "/settings/health", label: "Cleanup" },
  { href: "/settings/advanced", label: "Advanced" },
  { href: "/settings/about", label: "About" },
] as const;

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <Page title="Settings" className="max-w-3xl space-y-6">
      <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-3">
        {SECTIONS.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 shrink-0 items-center rounded-lg px-3 text-sm transition-colors",
                active ? "bg-[var(--bg-tertiary)] text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {children}
    </Page>
  );
}
