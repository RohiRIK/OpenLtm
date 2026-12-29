import { useEffect, useRef } from "react";
import type { useRouter } from "next/navigation";

const EVENT = "ltm:open-memory";

/** Shows a memory on the map. An open map glides to it; from other screens the map opens on it. */
export function openOnMap(router: ReturnType<typeof useRouter>, id: number): void {
  if (window.location.pathname === "/graph") window.dispatchEvent(new CustomEvent<number>(EVENT, { detail: id }));
  else router.push(`/graph?memory=${id}`);
}

/** The map's side of `openOnMap`. */
export function useOpenOnMap(open: (id: number) => void): void {
  const latest = useRef(open);
  useEffect(() => { latest.current = open; });
  useEffect(() => {
    const onOpen = (e: Event): void => latest.current((e as CustomEvent<number>).detail);
    window.addEventListener(EVENT, onOpen);
    return () => window.removeEventListener(EVENT, onOpen);
  }, []);
}
