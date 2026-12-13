"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearToken } from "@/lib/auth";

export function Header({
  page = "dashboard",
  connected,
  error,
  onReconnect,
}: {
  page?: "dashboard" | "settings";
  connected?: boolean;
  error?: string | null;
  onReconnect?: () => void;
}) {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="relative z-999 shrink-0 border-b border-white/6 px-4 sm:px-6 h-12 flex items-center justify-between backdrop-blur-xs">
      <div className="flex items-center gap-3 min-w-0">
        <button className="text-sm font-medium text-white cursor-pointer" onClick={() => router.push("/dashboard")}>Monitor</button>
        {connected !== undefined && (
          <span
            className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-yellow-500 animate-pulse"}`}
            title={connected ? "live" : "reconnecting…"}
          />
        )}
        {error && (
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-xs text-red-400 truncate">{error}</span>
            {onReconnect && (
              <button
                onClick={onReconnect}
                className="text-xs text-red-400 hover:text-red-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                retry
              </button>
            )}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <span className="text-xs text-zinc-400 tabular-nums max-[360px]:hidden">
          {now?.toLocaleTimeString("en-GB") ?? "--:--:--"}
        </span>
        {page === "dashboard" ? (
          <button
            onClick={() => router.push("/settings")}
            className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            settings
          </button>
        ) : (
          <button
            onClick={() => router.push("/dashboard")}
            className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            dashboard
          </button>
        )}
        <button
          onClick={() => {
            clearToken();
            router.replace("/login");
          }}
          className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          logout
        </button>
      </div>
    </header>
  );
}
