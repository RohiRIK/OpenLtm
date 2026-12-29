import SideNav from "@/components/shell/SideNav";

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen min-h-0 flex-col selection:bg-[var(--accent)]/30 md:flex-row">
      <SideNav />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  );
}
