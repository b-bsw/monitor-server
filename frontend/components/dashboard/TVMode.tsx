"use client";
import { readingAge } from "@/lib/readings";
import { useCallback, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Maximize,
  Minimize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { useMachines } from "../machines/MachineProvider";
import { CommandPalette } from "../CommandPalette";
import { Button } from "@/components/ui/button";
import {
  apiFetch,
  clearToken,
  getToken,
  isTokenExpired,
  refreshToken,
} from "@/lib/auth";
import { status, uptimeLabel, sourceLabel } from "../machines/model";
import { MachineCards } from "./MachineCards";
import { TVSettings, type TVView, tvPath } from "./TVSettings";

function useWakeLock() {
  useEffect(() => {
    if (!navigator.wakeLock) return;
    let stopped = false;
    let lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.hidden || stopped || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped || document.hidden || (lock && !lock.released))
          await next.release();
        else lock = next;
      } catch {
        /* Unsupported or denied. Playback can continue. */
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
}

function TVStatus({
  name,
  status,
  source,
  uptime,
  updated,
}: {
  name: string;
  status: string;
  source?: string;
  uptime?: string;
  updated?: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { seconds: age } = readingAge(now, updated);
  const live = ["online", "running", "live", "polling"].includes(status);
  const stale = status === "stale";
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-3">
      <h1 className="monitor-heading min-w-0 break-all">{name}</h1>
      <span
        role="status"
        className={
          live && !stale ? "text-xs text-emerald-400" : "text-xs text-amber-400"
        }
      >
        {stale ? "stale" : status}
      </span>
      <span
        className="text-xs tabular-nums text-muted-foreground"
        title={updated ? new Date(updated).toLocaleString() : undefined}
      >
        {source && source + " · "}
        {age === null ? "Awaiting data" : "Updated " + age + "s ago"}
      </span>
      {uptime && (
        <span className="text-sm tabular-nums">
          <span className="mr-2 text-xs text-muted-foreground">Uptime</span>
          {uptime}
        </span>
      )}
      <time className="ml-auto text-sm tabular-nums">
        {new Date(now).toLocaleTimeString("en-GB")}
      </time>
    </div>
  );
}

function RemoteTV({ id }: { id: string }) {
  const { machines, overview, error } = useMachines();
  const n = machines.find((m) => m.ID === id);
  return (
    <>
      <TVStatus
        name={n?.Name ?? id}
        source={n && sourceLabel(n)}
        uptime={n && !n.Local ? uptimeLabel(n) : undefined}
        status={n ? status(n) : "unavailable"}
        updated={n?.Updated ? n.Updated * 1000 : undefined}
      />
      {(error || overview?.error) && (
        <p className="text-amber-400 text-xs">{error || overview?.error}</p>
      )}
      {n && <MachineCards machine={n} tv />}
    </>
  );
}
function Playback({
  initial,
  view,
  onSave,
  exit,
}: {
  initial: string;
  view: TVView;
  onSave: (v: TVView) => void;
  exit: () => void;
}) {
  const { interval_seconds, rotate } = view.settings;
  const nodes = initial === "local" ? [] : view.settings.nodes;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [search, setSearch] = useState(false);
  const [config, setConfig] = useState(false);
  const [visible, setVisible] = useState(true);
  const [full, setFull] = useState(false);
  const [warning, setWarning] = useState("");
  const id = nodes[index] ?? initial;
  const count = nodes.length;
  const leavingFull = useRef(false);
  const scroll = useRef<HTMLElement>(null);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [id]);
  useWakeLock();
  const step = useCallback(
    (delta: number) => setIndex((i) => (i + delta + count) % count),
    [count],
  );
  useEffect(() => {
    if (!rotate || count < 2 || paused || config || search) return;
    const timer = setTimeout(() => step(1), interval_seconds * 1000);
    return () => clearTimeout(timer);
  }, [rotate, count, paused, config, search, interval_seconds, index, step]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function show() {
      setVisible(true);
      clearTimeout(timer);
      timer = setTimeout(() => setVisible(false), 5000);
    }
    function key(e: KeyboardEvent) {
      show();
      if (!config && !search && e.key === "Escape" && !e.defaultPrevented)
        exit();
    }
    show();
    window.addEventListener("pointermove", show);
    window.addEventListener("pointerdown", show);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", show);
      window.removeEventListener("pointerdown", show);
      window.removeEventListener("keydown", key);
    };
  }, [config, search, exit]);
  useEffect(() => {
    function changed() {
      // Browsers can consume Escape before it reaches the page.
      if (!document.fullscreenElement && !leavingFull.current) exit();
      leavingFull.current = false;
      setFull(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, [exit]);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) {
        leavingFull.current = true;
        await document.exitFullscreen();
      } else await document.documentElement.requestFullscreen();
      setWarning("");
    } catch {
      setWarning("Fullscreen unavailable. TV mode is still active.");
    }
  }
  return (
    <main
      className="h-dvh overflow-y-auto bg-background px-4 pt-4 pb-20 text-foreground sm:px-6 scrollbar-hide"
      ref={scroll}
    >
      <div key={id}>{<RemoteTV id={id} />}</div>
      <div
        className={`fixed bottom-4 left-1/2 z-30 max-w-[96vw] -translate-x-1/2 rounded-xl border bg-popover/95 p-1 shadow-lg transition-opacity ${visible || config ? "" : "pointer-events-none opacity-0 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100"}`}
      >
        {warning && (
          <p role="status" className="p-2 text-xs text-amber-400">
            {warning}
          </p>
        )}
        <div className="flex items-center justify-center gap-1 max-[380px]:gap-0 max-[380px]:[&_button]:size-8">
          {count > 1 && (
            <>
              <Button
                variant="ghost"
                size="icon"
                title="Previous machine"
                aria-label="Previous machine"
                onClick={() => step(-1)}
              >
                <SkipBack />
              </Button>
              <span className="text-xs tabular-nums">
                {index + 1}/{count}
              </span>
              {rotate && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={paused ? "Resume" : "Pause"}
                  aria-label={paused ? "Resume" : "Pause"}
                  onClick={() => setPaused(!paused)}
                >
                  {paused ? <Play /> : <Pause />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                title="Next machine"
                aria-label="Next machine"
                onClick={() => step(1)}
              >
                <SkipForward />
              </Button>
            </>
          )}
          <CommandPalette
            id={id}
            tv
            onOpenChange={setSearch}
            fullscreen={fullscreen}
          />
          {initial !== "local" && (
            <TVSettings
              view={view}
              machine={id}
              open={config}
              setOpen={setConfig}
              onSave={(v) => {
                setIndex(0);
                setPaused(false);
                setConfig(false);
                onSave(v);
              }}
              onClose={() => setConfig(false)}
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            title={full ? "Leave fullscreen" : "Fullscreen"}
            aria-label={full ? "Leave fullscreen" : "Fullscreen"}
            onClick={fullscreen}
          >
            {full ? <Minimize /> : <Maximize />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title="Exit TV mode"
            aria-label="Exit TV mode"
            onClick={exit}
          >
            <X />
          </Button>
        </div>
      </div>
    </main>
  );
}

export function TVMode({ initial }: { initial: string }) {
  const router = useRouter();
  const [view, setView] = useState<TVView | undefined>(
    initial === "local"
      ? {
          version: 0,
          settings: { nodes: [], rotate: false, interval_seconds: 30 },
        }
      : undefined,
  );
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const exit = useCallback(
    () => router.replace("/dashboard?node=" + encodeURIComponent(initial)),
    [router, initial],
  );
  useEffect(() => {
    let stopped = false;
    function login() {
      if (!stopped) {
        clearToken();
        router.replace("/login");
      }
    }
    async function renew() {
      const token = getToken();
      if (!token || isTokenExpired(token)) {
        login();
        return;
      }
      if (!(await refreshToken(controller.signal))) login();
    }
    const timer = setInterval(renew, 30 * 60 * 1000);
    const controller = new AbortController();
    const token = getToken();
    if (!token || isTokenExpired(token)) login();
    else {
      void renew();
      if (initial !== "local")
        apiFetch<TVView>(tvPath, { signal: controller.signal })
          .then((v) => {
            if (!stopped) setView(v);
          })
          .catch(() => {
            if (!stopped) setFailed(true);
          });
    }
    return () => {
      stopped = true;
      clearInterval(timer);
      controller.abort();
    };
  }, [router, attempt, initial]);
  if (!view)
    return (
      <main className="flex h-dvh items-center justify-center gap-3 text-sm">
        {failed ? (
          <>
            <span>TV settings unavailable</span>
            <Button
              onClick={() => {
                setFailed(false);
                retry((x) => x + 1);
              }}
            >
              Retry
            </Button>
            <Button variant="outline" onClick={exit}>
              Exit
            </Button>
          </>
        ) : (
          "Loading TV mode…"
        )}
      </main>
    );
  return (
    <Playback view={view} initial={initial} onSave={setView} exit={exit} />
  );
}
