"use client";

import { useRouter } from "next/navigation";

// Dashboard views read useSearchParams entirely on the client. A prefetched
// dashboard route can otherwise restore the previous machine's query.
export function navigateDashboard(target: string) {
  if (location.pathname !== "/dashboard" || !target.startsWith("/dashboard?"))
    return false;
  if (target !== location.pathname + location.search + location.hash) {
    window.history.pushState(null, "", target);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  return true;
}

export function useMonitorNavigation() {
  const router = useRouter();
  return (target: string) => {
    if (!navigateDashboard(target)) router.push(target);
  };
}
