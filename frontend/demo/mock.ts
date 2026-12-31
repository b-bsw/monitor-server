"use client";

import { useEffect, useState } from "react";
import { dailyPower, power, sample } from "./samples";
// These exports replace the three network-facing modules only in demo/tsconfig.json.
export const getToken = () => "demo";
export const isTokenExpired = (token: string) => token !== getToken();
export const refreshToken = async (signal?: AbortSignal) =>
  signal?.aborted ? null : getToken();
export function clearToken() {}

function history(now: number, hours: number, busy: boolean) {
  const range = (Avg: number) => ({ Avg, Min: Avg - 2, Max: Avg + 2 });
  const minutes = Math.min(168, hours) * 60;
  return Array.from({ length: minutes }, (_, i) => ({
    Time: (Math.floor(now / 60000) - minutes + i) * 60,
    Values: {
      CPU: range((busy ? 91 : 32) + 6 * Math.sin(i / 12)),
      RAM: range((busy ? 88 : 59) + 3 * Math.sin(i / 57)),
      Disk: range(42),
      "RX B/s": range(45000 + 10000 * Math.sin(i / 6)),
      "TX B/s": range(16000 + 10000 * Math.cos(i / 6)),
    },
  }));
}

// Edits live only in the current browser tab and disappear on reload.
const settings = new Map<string, unknown>();
function read(path: string, options: RequestInit) {
  const { pathname, searchParams } = new URL(path, "https://demo.invalid");
  if (!path.startsWith("/api/")) throw new Error("Unavailable in demo mode");
  const now = Date.now();
  if (
    pathname === "/api/settings/tv" ||
    pathname.startsWith("/api/settings/dashboard/")
  ) {
    if (options.method === "DELETE") settings.delete(path);
    if (options.method === "PUT") {
      const { version, settings: values } = JSON.parse(String(options.body));
      settings.set(path, {
        version: version + 1,
        settings: values,
        source: searchParams.has("node") ? "node" : "shared",
      });
    }
    if (settings.has(pathname) || settings.has(path))
      return settings.get(path) ?? settings.get(pathname);
    if (pathname === "/api/settings/tv")
      return {
        version: 1,
        settings: { nodes: [], rotate: false, interval_seconds: 30 },
      };
    return { version: 0, source: "builtin", settings: { cards: [] } };
  }
  const machines = sample(now);
  if (pathname === "/api/overview")
    return {
      nodes: machines,
      primary: machines[0].ID,
      configured: true,
      last_success: Math.floor(now / 6000) * 6,
      live_source: "stream",
      live_last_success: Math.floor(now / 1000),
      error: "",
      health: [],
      alerts: [
        {
          Key: "beszel.demo1/docker/worker",
          Flag: true,
          Label: "web-VM101 · Docker worker unhealthy",
          Value: 100,
          Threshold: 100,
        },
      ],
    };
  if (pathname === "/api/power") return power(72, Math.floor(now / 1000));
  if (pathname === "/api/power/history") return dailyPower(72, now);
  const [, , , id, section] = pathname.split("/");
  const machine = machines.find((m) => m.ID === id);
  if (machine && pathname.startsWith("/api/nodes/")) {
    if (section === "connections") return [];
    if (section === "history")
      return history(
        now,
        Number(searchParams.get("hours")),
        machine.Kind === "VM",
      );
    if (!section) return machine;
  }
  throw new Error("Unavailable in demo mode");
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  options.signal?.throwIfAborted();
  return read(path, options) as T;
}

export function useData<T>(
  path: string,
  ms: number | ((value?: T) => number) = 1000,
) {
  const [result, setResult] = useState<{
    path: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      try {
        const data = read(path, {}) as T;
        setResult({ path, data });
        timer = setTimeout(update, typeof ms === "function" ? ms(data) : ms);
      } catch {
        setResult({ path, error: "Unavailable in demo mode" });
      }
    }
    timer = setTimeout(update, 0);
    return () => clearTimeout(timer);
  }, [path, ms]);
  return result?.path === path ? result : { path };
}

export function usePing() {
  const [running, setRunning] = useState(false);
  const [sent, setSent] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSent((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const count = Math.min(60, sent);
  const latencies = Array.from(
    { length: count },
    (_, i) => 12 + Math.sin(sent - count + i) * 4,
  );
  return {
    running,
    sent,
    latencies,
    loss: 0,
    current: latencies.at(-1) ?? null,
    min: count ? Math.min(...latencies) : null,
    max: count ? Math.max(...latencies) : null,
    avg: count ? latencies.reduce((a, b) => a + b, 0) / count : null,
    start: () => {
      setSent(1);
      setRunning(true);
    },
    stop: () => setRunning(false),
  };
}
