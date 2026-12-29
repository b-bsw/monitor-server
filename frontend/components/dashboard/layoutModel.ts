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
  network: "Network",
  disk: "Disk",
  ping: "Ping",
  health: "Health",
  containers: "Containers",
  temperature: "Temperature",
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
const legacySpans: Record<PanelId, Span> = {
  cpu: 6,
  memory: 6,
  network: 6,
  disk: 6,
  ping: 6,
  health: 6,
  containers: 4,
  temperature: 8,
  power: 12,
  footer: 12,
};
const partners: Partial<Record<PanelId, PanelId>> = {
  network: "disk",
  disk: "network",
  ping: "health",
  health: "ping",
  containers: "temperature",
  temperature: "containers",
};
// Each group fills a row independently when a host lacks data or a panel is hidden.
const liveRows: PanelId[][] = [
  ["cpu", "memory", "network", "power"],
  ["temperature", "containers"],
  ["health", "disk", "ping"],
  ["footer"],
];

function liveSpan(id: PanelId, count: number, size: Screen): Span {
  if (count === 1) return 12;
  if (count === 4) return 3;
  if (count === 3) return 4;
  if (size === "desktop" || size === "wide") {
    if (id === "temperature") return 8;
    if (id === "containers") return 4;
  }
  return 6;
}

export const defaults: LayoutCard[] = liveRows.flatMap((group) =>
  group.map((id) => ({
    id,
    span: liveSpan(id, group.length, "wide"),
    hidden: false,
  })),
);
const tvDefaults: LayoutCard[] = Object.entries(legacySpans).map(
  ([id, span]) => ({ id, span, hidden: id === "power" }),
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

// Saving a copy of an inherited layout would freeze it across future upgrades.
export function sameLayout(cards: LayoutCard[], original: LayoutCard[]) {
  return (
    cards.length === original.length &&
    cards.every((card, i) => {
      const other = original[i];
      return (
        card.id === other.id &&
        card.span === other.span &&
        card.hidden === other.hidden
      );
    })
  );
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

function arrangeLive(visible: LayoutCard[], size: Screen) {
  const limit =
    size === "phone" ? 1 : size === "wide" ? 4 : size === "desktop" ? 3 : 2;
  const result: { id: PanelId; span: Span; row: number; hidden: boolean }[] =
    [];
  let row = 0;
  for (const group of liveRows) {
    const ids = group.filter((id) => visible.some((c) => c.id === id));
    // Split four readings into two pairs at laptop widths.
    const perRow = ids.length === 4 && limit === 3 ? 2 : limit;
    for (let start = 0; start < ids.length; start += perRow) {
      const cells = ids.slice(start, start + perRow);
      for (const id of cells) {
        result.push({
          id,
          span: liveSpan(id, cells.length, size),
          row,
          hidden: false,
        });
      }
      row++;
    }
  }
  return result;
}

// Compute the same row boundaries as CSS grid so the expansion follows its row.
// Only modify the render copy. A missing panel must survive a later save.
export function arrange(
  cards: LayoutCard[],
  available: Set<string>,
  size: Screen,
) {
  const visible = cards.filter((c) => !c.hidden && available.has(c.id));
  // Respect explicit reordering and resizing, including older saved profiles.
  if (
    cards.length === defaults.length &&
    cards.every(
      (c, i) => c.id === defaults[i].id && c.span === defaults[i].span,
    )
  ) {
    return arrangeLive(visible, size);
  }
  let used = 0;
  let row = 0;
  return visible.map((c) => {
    let span = c.span;
    const compact = size === "tablet" || size === "medium";
    if (size === "phone") span = 12;
    else if (size === "tablet" && c.id === "temperature" && span === 4)
      span = 12;
    else if (
      compact &&
      span < 6 &&
      !(
        size === "medium" &&
        ["cpu", "memory", "temperature", "containers"].includes(c.id)
      )
    )
      span = 6;
    else if (size === "medium" && span === 3) span = 4;
    else if (
      size === "desktop" &&
      span === 3 &&
      ["temperature", "network", "ping", "memory"].includes(c.id)
    )
      span = 4;
    if (size === "tablet" && span === 8) span = 12;
    const id = c.id as PanelId;
    const partner = partners[id];
    if (
      partner &&
      !visible.some((p) => p.id === partner) &&
      c.span === legacySpans[id]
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
