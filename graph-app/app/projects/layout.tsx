"use client";

import ProjectSubNav from "@/components/shell/ProjectSubNav";

export default function ProjectsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col h-full w-full">
      <ProjectSubNav />
      <div className="flex-1 min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
