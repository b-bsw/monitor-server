"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useData } from "@/hooks/useData";
import type { Overview } from "./model";
function useInventory() {
  const { data, error } = useData<Overview>("/api/overview", 1000);
  return {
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
