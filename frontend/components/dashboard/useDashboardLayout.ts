"use client";
import { useEffect, useState, useCallback } from "react";
import { apiFetch } from "@/lib/auth";
import {
  cardsOf,
  layoutPath,
  sameLayout,
  type LayoutCard,
  type LayoutView,
} from "./layoutModel";

type Profile = "default" | "tv";
type Scope = "node" | "shared";
type Draft = {
  profile: Profile;
  scope: Scope;
  original: LayoutView;
  shared: LayoutView;
  cards: LayoutCard[];
  reset: boolean;
  dirty: boolean;
};
export function useDashboardLayout(
  machine: string,
  profile: Profile = "default",
) {
  const [live, setLive] = useState<LayoutView>();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<LayoutView>(layoutPath(profile, machine), {
      signal: controller.signal,
    })
      .then((view) => {
        if (!controller.signal.aborted) {
          setLive(view);
          setError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Cannot load layout. Showing the last available layout.");
      });
    return () => controller.abort();
  }, [machine, profile, retry]);

  const edit = useCallback(
    async function edit(profile: Profile = "default", scope: Scope = "node") {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const [shared, own] = await Promise.all([
          machine === "local"
            ? Promise.resolve<LayoutView>({
                version: 0,
                source: "builtin",
                settings: { cards: [] },
              })
            : apiFetch<LayoutView>(layoutPath(profile)),
          apiFetch<LayoutView>(layoutPath(profile, machine)),
        ]);
        if (profile === "default") setLive(own);
        const original = scope === "node" ? own : shared;
        setDraft({
          profile,
          scope,
          shared,
          original,
          cards: cardsOf(original, profile, machine === "local"),
          reset: false,
          dirty: false,
        });
      } catch {
        setError("Cannot load layout for editing. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [machine],
  );
  useEffect(() => {
    if (profile !== "default" || !live) return;
    function launch() {
      const url = new URL(location.href);
      if (url.searchParams.get("edit") !== "1") return;
      url.searchParams.delete("edit");
      window.history.replaceState(null, "", url);
      if (!draft) void edit();
    }
    window.addEventListener("monitor:edit-layout", launch);
    const timer = setTimeout(launch, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("monitor:edit-layout", launch);
    };
  }, [live, draft, edit, profile]);
  function change(cards: LayoutCard[]) {
    if (draft && !busy)
      setDraft({
        ...draft,
        cards,
        reset: false,
        dirty: !sameLayout(
          cards,
          cardsOf(draft.original, draft.profile, machine === "local"),
        ),
      });
  }
  function reset() {
    if (draft)
      setDraft({
        ...draft,
        cards: cardsOf(
          draft.scope === "node" ? draft.shared : undefined,
          draft.profile,
          machine === "local",
        ),
        dirty: true,
        reset: true,
      });
  }
  function cancel() {
    setDraft(undefined);
    setError("");
    setNotice("");
  }
  async function save() {
    if (!draft?.dirty || busy) return;
    setBusy(true);
    setError("");
    const { profile, scope, original, cards, reset } = draft;
    try {
      const view = await apiFetch<LayoutView>(
        layoutPath(profile, scope === "node" ? machine : undefined),
        {
          method: reset ? "DELETE" : "PUT",
          body: JSON.stringify({
            version: original.version,
            ...(reset ? {} : { settings: { cards } }),
          }),
        },
      );
      const overridden = scope === "shared" && live?.source === "node";
      if (profile === "default" && !overridden) setLive(view);
      setDraft(undefined);
      setNotice(
        profile === "tv"
          ? "TV layout saved."
          : overridden
            ? "Shared layout saved. This machine has its own layout."
            : "Layout saved.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save layout.");
    } finally {
      setBusy(false);
    }
  }
  return {
    draft,
    live,
    busy,
    error,
    notice,
    edit,
    reset,
    cancel,
    save,
    change,
    reload: () => {
      if (draft) void edit(draft.profile, draft.scope);
      else setRetry((v) => v + 1);
    },
  };
}
