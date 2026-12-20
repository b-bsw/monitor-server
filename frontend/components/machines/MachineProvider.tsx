"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useData } from "@/hooks/useData";
import { apiFetch } from "@/lib/auth";
import {
  defaults,
  inventory,
  type Machine,
  type MachinePreferences,
} from "./model";

type View = { version: number; settings: MachinePreferences };
const path = "/api/settings/machines";

function useInventory() {
  const { data, error } = useData<Machine[]>("/api/nodes", 15000);
  const [view, setView] = useState<View>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<View>(path, { signal: controller.signal })
      .then((v) => {
        if (controller.signal.aborted) return;
        setView(v);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const settings = view?.settings ?? defaults;
  const machines = useMemo(
    () => inventory(data ?? [], settings.local_name),
    [data, settings.local_name],
  );
  async function save(settings: MachinePreferences) {
    if (!view) throw new Error("Machine settings unavailable.");
    const next = await apiFetch<View>(path, {
      method: "PUT",
      body: JSON.stringify({ version: view.version, settings }),
    });
    setView(next);
  }
  return {
    machines,
    local: machines[0],
    error,
    settings,
    failed,
    save,
    localHost: data?.find((n) => n.ID === "local")?.Name,
    ready: !!view,
    loading:
      (!view && !failed) ||
      (!data && !error && settings.default_node !== "local"),
    reload: () => setAttempt((n) => n + 1),
  };
}

const Context = createContext<ReturnType<typeof useInventory> | null>(null);
export function MachineProvider({ children }: { children: ReactNode }) {
  const value = useInventory();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useMachines() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing MachineProvider");
  return value;
}
