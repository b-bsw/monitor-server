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
    let generation = 0;
    async function poll() {
      const current = ++generation;
      let data: T | undefined;
      try {
        data = await apiFetch<T>(path, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (generation !== current) return;
        if (view && !valid(data)) throw new Error("Invalid machine data");
        if (!controller.signal.aborted) set({ path, data });
      } catch (e) {
        if (generation !== current) return;
        if (!controller.signal.aborted)
          set({
            path,
            error: e instanceof Error ? e.message : "Request failed",
          });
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
    function valid(data: unknown) {
      const item = data as {
        ID?: string;
        Values?: object;
        nodes?: unknown;
        clusters?: object;
      } | null;
      if (view === "node")
        return item?.ID === path.split("/").pop() && !!item?.Values;
      return Array.isArray(item?.nodes) && !!item?.clusters;
    }
    poll();
    if (token && view) {
      try {
        socket = new WebSocket(
          getWsUrl(token) + "&view=" + view + "&id=" + path.split("/").pop(),
        );
        socket.onmessage = (event) => {
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch {
            return; // Keep the fallback poll scheduled.
          }
          if (
            !controller.signal.aborted &&
            msg?.type === view &&
            valid(msg.data)
          ) {
            generation++; // Ignore any slower HTTP response already in flight.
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
