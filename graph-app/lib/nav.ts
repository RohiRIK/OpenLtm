import { FolderTree, Inbox, Network, Settings, Table2 } from "lucide-react";

export const NAV_ITEMS = [
  { href: "/graph", label: "Map", icon: Network },
  { href: "/projects", label: "Projects", icon: FolderTree },
  { href: "/collections", label: "Collections", icon: Table2 },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;
