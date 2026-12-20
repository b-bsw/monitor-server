"use client";
import { useEffect, useState } from "react";
import { apiFetch, getToken } from "@/lib/auth";
import { getWsUrl } from "@/hooks/useMetrics";

export function useData<T>(
  path: string,
  ms: number | ((data?: T) => number) = 5000,
) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({
    path: "",
  });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let data: T | undefined;
      try {
        data = await apiFetch<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) set({ path, data });
      } catch (e) {
        if (!controller.signal.aborted) set({ path, error: String(e) });
      }
      if (!controller.signal.aborted)
        timer = setTimeout(poll, typeof ms === "function" ? ms(data) : ms);
    }
    let socket: WebSocket | undefined;
    const token = getToken();
    const view =
      path === "/api/overview"
        ? "overview"
        : /^\/api\/nodes\/[^/]+$/.test(path)
          ? "node"
          : "";
    poll();
    if (token && view) {
      try {
        socket = new WebSocket(
          getWsUrl(token) + "&view=" + view + "&id=" + path.split("/").pop(),
        );
        socket.onmessage = (event) => {
          const msg = JSON.parse(event.data);
          if (!controller.signal.aborted && msg.type === view) {
            set({ path, data: msg.data });
            clearTimeout(timer);
            timer = setTimeout(poll, 15000);
          }
        };
      } catch {
        /* Keep HTTP polling when a proxy does not allow WebSocket. */
      }
    }
    return () => {
      controller.abort();
      socket?.close();
      clearTimeout(timer);
    };
  }, [path, ms]);
  return state.path === path ? state : { path };
}
