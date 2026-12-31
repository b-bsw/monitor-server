"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useData } from "@/hooks/useData";
import { liveWindow } from "../dashboard/snapshot";
import type { Overview } from "./model";
function useInventory() {
  const { data, error } = useData<Overview>("/api/overview", 1000);
  const [recent, setRecent] = useState(() => ({
    data,
    points: liveWindow(new Map(), data?.nodes ?? []),
  }));
  if (recent.data !== data) {
    setRecent({ data, points: liveWindow(recent.points, data?.nodes ?? []) });
  }
  return {
    recent: recent.points,
    machines: data?.nodes ?? [],
    primary: data?.primary ?? "",
    overview: data,
    error,
    loading: !data && !error,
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
