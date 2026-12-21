"use client";

import { useRouter } from "next/navigation";

export function useMonitorNavigation() {
  const router = useRouter();
  return (target: string) => {
    // Dashboard views read useSearchParams entirely on the client. A prefetched
    // dashboard route can otherwise restore the previous machine's query.
    if (location.pathname === "/dashboard" && target.startsWith("/dashboard?")) {
      if (target !== location.pathname + location.search + location.hash)
        window.history.pushState(null, "", target);
      return;
    }
    router.push(target);
  };
}
