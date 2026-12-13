"use client";
import { Button } from "@/components/ui/button";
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
        <Button
          variant="ghost"
          size="sm"
          className="h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-sm font-medium text-white cursor-pointer"
          onClick={() => router.push("/dashboard")}
        >
          Monitor
        </Button>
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
              <Button
                variant="link"
                size="xs"
                onClick={onReconnect}
                className="h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-red-400 hover:text-red-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                retry
              </Button>
            )}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <span className="text-xs text-zinc-400 tabular-nums max-[360px]:hidden">
          {now?.toLocaleTimeString("en-GB") ?? "--:--:--"}
        </span>
        {page === "dashboard" ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push("/settings")}
            className="h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            settings
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push("/dashboard")}
            className="h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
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
          className="h-auto p-0 hover:bg-transparent dark:hover:bg-transparent text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          logout
        </Button>
      </div>
    </header>
  );
}
