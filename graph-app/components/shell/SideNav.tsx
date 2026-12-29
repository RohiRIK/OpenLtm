"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brain } from "lucide-react";
import AskDialog from "@/components/shell/AskDialog";
import Omnibar from "@/components/shell/Omnibar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { api } from "@/lib/api";
import { NAV_ITEMS } from "@/lib/nav";
import { useWebSocket } from "@/lib/useWebSocket";
import { cn } from "@/lib/utils";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:7331";

/** The app's only menu: a column on the left, or a row on top on narrow screens. */
export default function SideNav() {
  const pathname = usePathname();
  const [pending, setPending] = useState(0);

  const loadPending = useCallback(() => {
    // The count is a hint; the inbox itself reports load errors.
    api.stats().then((s) => setPending(s.pending)).catch(() => {});
  }, []);
  useEffect(loadPending, [loadPending, pathname]);
  useWebSocket(WS_URL, loadPending);

  return (
    <header className="z-40 flex shrink-0 items-center gap-2 bg-[var(--bg-secondary)] px-3 py-2 md:w-52 md:flex-col md:items-stretch md:gap-4 md:py-4">
      <Link href="/graph" aria-label="OpenLTM" className="flex shrink-0 items-center gap-2 px-1 md:px-3">
        <Brain className="h-5 w-5 text-[var(--accent)]" />
        <span className="hidden font-semibold md:inline">OpenLTM</span>
      </Link>
      <Omnibar />
      <nav aria-label="Main" className="flex min-w-0 flex-1 gap-1 overflow-x-auto md:flex-col">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 shrink-0 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                active
                  ? "bg-[var(--bg-tertiary)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
              {href === "/inbox" && pending > 0 && (
                <span className="ml-auto tabular-nums text-[var(--accent)]">{pending}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="flex shrink-0 items-center gap-1 md:flex-col md:items-stretch">
        <AskDialog />
        <ThemeToggle />
      </div>
    </header>
  );
}
