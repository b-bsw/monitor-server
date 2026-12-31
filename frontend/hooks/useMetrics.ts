"use client";
import { useEffect, useRef, useState, useCallback } from "react";
export function getWsUrl(token: string): string {
  // Prefer explicit WS URL (set in docker-compose / .env.local)
  const explicit = process.env.NEXT_PUBLIC_WS_URL;
  if (explicit) return `${explicit}/ws?token=${encodeURIComponent(token)}`;

  // Fallback: derive from API URL
  const api = process.env.NEXT_PUBLIC_API_URL ?? "";
  const base = api
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://");
  const wsBase =
    base ||
    `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}

const PING_INTERVAL = 1000;
export function usePing() {
  const [latencies, setLatencies] = useState<number[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [min, setMin] = useState<number | null>(null);
  const [max, setMax] = useState<number | null>(null);
  const [avg, setAvg] = useState<number | null>(null);
  const [loss, setLoss] = useState(0);
  const [sent, setSent] = useState(0);
  const [running, setRunning] = useState(false);
  const session = useRef<AbortController | null>(null);
  useEffect(() => () => session.current?.abort(), []);

  const stop = useCallback(() => {
    session.current?.abort();
    session.current = null;
    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    const controller = new AbortController();
    session.current = controller;
    const { signal } = controller;
    setRunning(true);
    setLatencies([]);
    setCurrent(null);
    setMin(null);
    setMax(null);
    setAvg(null);
    setLoss(0);
    setSent(0);

    let sentCount = 0;
    let received = 0;
    let sum = 0;
    let timer: ReturnType<typeof setTimeout>;
    signal.onabort = () => clearTimeout(timer);

    async function ping() {
      sentCount++;
      setSent(sentCount);
      const t0 = performance.now();
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL ?? ""}/ping?_=${t0}`,
          {
            cache: "no-store",
            signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          },
        );
        if (signal.aborted) return;
        if (!res.ok) throw new Error();
        const rtt = performance.now() - t0;
        received++;
        sum += rtt;
        setCurrent(rtt);
        setLatencies((previous) => [...previous.slice(-59), rtt]);
        setMin((previous) => Math.min(previous ?? rtt, rtt));
        setMax((previous) => Math.max(previous ?? rtt, rtt));
        setAvg(sum / received);
      } catch {
        if (signal.aborted) return;
        setCurrent(null);
      }
      setLoss(((sentCount - received) / sentCount) * 100);
      timer = setTimeout(ping, PING_INTERVAL);
    }
    await ping();
  }, []);

  return {
    latencies,
    current,
    min,
    max,
    avg,
    loss,
    sent,
    running,
    start,
    stop,
  };
}

export function useAutoRefreshToken() {
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    import("@/lib/auth").then(
      ({ getToken, isTokenExpired, refreshToken, clearToken }) => {
        const token = getToken();
        if (!token || isTokenExpired(token)) {
          clearToken();
          window.location.href = "/login";
          return;
        }
        refreshToken();
      },
    );
  }, []);
}
