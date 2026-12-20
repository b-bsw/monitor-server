export const widths = {
  3: "col-span-3",
  4: "col-span-4",
  6: "col-span-6",
  8: "col-span-8",
  12: "col-span-12",
} as const;
export type Span = keyof typeof widths;
export const names = {
  cpu: "CPU",
  memory: "Memory",
  uptime: "Uptime",
  network: "Network",
  disk: "Disk",
  ping: "Ping",
  health: "Health",
  containers: "Containers",
  processes: "Processes",
  power: "Power",
  footer: "Summary",
};
export type PanelId = keyof typeof names;
export type LayoutCard = { id: string; span: Span; hidden: boolean };
export type LayoutView = {
  version: number;
  source: "builtin" | "shared" | "node";
  settings: { cards: LayoutCard[] };
};
const initialSpans: Record<PanelId, Span> = {
  cpu: 4,
  memory: 4,
  uptime: 4,
  network: 6,
  disk: 6,
  ping: 6,
  health: 6,
  containers: 4,
  processes: 8,
  power: 12,
  footer: 12,
};
const partners: Partial<Record<PanelId, PanelId>> = {
  network: "disk",
  disk: "network",
  ping: "health",
  health: "ping",
  containers: "processes",
  processes: "containers",
};
export const defaults: LayoutCard[] = Object.entries(initialSpans).map(
  ([id, span]) => ({ id, span, hidden: false }),
);
const tvDefaults = defaults.map((card) =>
  card.id === "power" ? { ...card, hidden: true } : card,
);

export function cardsOf(
  view?: LayoutView,
  profile: "default" | "tv" = "default",
) {
  const saved = view?.settings?.cards ?? [];
  const base = profile === "tv" ? tvDefaults : defaults;
  const missing = base.filter((c) => !saved.some((s) => s.id === c.id));
  // Keep the summary last when upgrading a saved layout that ends with it.
  if (saved.at(-1)?.id === "footer") {
    return [...saved.slice(0, -1), ...missing, saved[saved.length - 1]];
  }
  return [...saved, ...missing];
}

export function layoutPath(profile: "default" | "tv", node?: string) {
  return (
    "/api/settings/dashboard/" +
    profile +
    (node ? "?node=" + encodeURIComponent(node) : "")
  );
}

export type Screen = "phone" | "tablet" | "medium" | "desktop" | "wide";
const breaks = ["40rem", "48rem", "64rem", "80rem"];
export function screen(): Screen {
  const index = breaks.findIndex(
    (w) => !matchMedia("(min-width: " + w + ")").matches,
  );
  return (["phone", "tablet", "medium", "desktop"] as const)[index] ?? "wide";
}
export function subscribe(resize: () => void) {
  const queries = breaks.map((w) => matchMedia("(min-width: " + w + ")"));
  queries.forEach((q) => q.addEventListener("change", resize));
  return () => queries.forEach((q) => q.removeEventListener("change", resize));
}

// Compute the same row boundaries as CSS grid so the expansion follows its row.
// Only modify the render copy. A missing agent panel must survive a later save.
export function arrange(
  cards: LayoutCard[],
  available: Set<string>,
  size: Screen,
) {
  const visible = cards.filter((c) => !c.hidden && available.has(c.id));
  let used = 0;
  let row = 0;
  return visible.map((c) => {
    let span = c.span;
    const compact = size === "tablet" || size === "medium";
    if (size === "phone") span = 12;
    else if (size === "tablet" && c.id === "uptime" && span === 4) span = 12;
    else if (
      compact &&
      span < 6 &&
      !(
        size === "medium" &&
        ["cpu", "memory", "uptime", "containers"].includes(c.id)
      )
    )
      span = 6;
    else if (size === "medium" && span === 3) span = 4;
    else if (
      size === "desktop" &&
      span === 3 &&
      ["processes", "network", "ping", "memory"].includes(c.id)
    )
      span = 4;
    if (size === "tablet" && span === 8) span = 12;
    const id = c.id as PanelId;
    const partner = partners[id];
    if (
      partner &&
      !visible.some((p) => p.id === partner) &&
      c.span === initialSpans[id]
    )
      span = 12;
    if (used + span > 12) {
      row++;
      used = 0;
    }
    used += span;
    return { ...c, span, row, id };
  });
}
