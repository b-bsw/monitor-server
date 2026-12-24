"use client";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { readingAge } from "@/lib/readings";
import { clearToken } from "@/lib/auth";

export function Header({
  page = "dashboard",
  status,
  updated,
  error,
  onReconnect,
}: {
  page?: "dashboard" | "settings";
  status?: string;
  updated?: number;
  error?: string | null;
  onReconnect?: () => void;
}) {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);

  const { seconds, stale } = readingAge(now?.getTime() ?? 0, updated);
  const active =
    status && ["live", "online", "running", "polling"].includes(status);
  const label =
    (active || status === "reconnecting") && stale ? "stale" : status;
  const warning = label === "stale";
  const showAge = warning || (seconds !== null && status === "reconnecting");
  const showNotice = showAge || !!error;

  return (
    <header className="relative z-999 shrink-0 border-b border-white/10 px-4 sm:py-1 backdrop-blur-sm backdrop-saturate-200 supports-backdrop-filter:bg-black/5 sm:px-6">
      <div className="flex min-h-11.75 flex-wrap items-center justify-between gap-x-2">
        <div className="flex flex-wrap items-center gap-x-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11 h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-sm font-medium text-white cursor-pointer"
            onClick={() => router.push("/dashboard")}
          >
            Monitor
          </Button>
          {label && (
            <span
              role="status"
              className="inline-flex items-center gap-2 text-xs text-amber-400"
            >
              <span
                className={`size-2 shrink-0 rounded-full ${active && !warning && !error ? "bg-emerald-500" : "bg-yellow-500"}`}
                title={label}
              />
              <span
                className={
                  active && !warning && label !== "polling"
                    ? "sr-only"
                    : "capitalize"
                }
              >
                {label}
              </span>
            </span>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-4">
          <span className="text-xs text-zinc-400 tabular-nums max-[23rem]:hidden">
            {now?.toLocaleTimeString("en-GB") ?? "--:--:--"}
          </span>
          {page === "dashboard" ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/settings")}
              className="min-h-[44px] h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              settings
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/dashboard")}
              className="min-h-[44px] h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              dashboard
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              clearToken();
              router.replace("/login");
            }}
            className="min-h-[44px] h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            logout
          </Button>
        </div>
      </div>
      {showNotice && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-xs">
          {showAge && seconds !== null && (
            <span className="text-amber-400 tabular-nums">
              Last update {seconds}s ago
            </span>
          )}
          {error && (
            <span role="alert" className="wrap-anywhere text-red-400">
              {error}
            </span>
          )}
          {onReconnect && (
            <Button
              variant="link"
              size="xs"
              className="px-0 underline"
              onClick={onReconnect}
            >
              Retry
            </Button>
          )}
        </div>
      )}
    </header>
  );
}
