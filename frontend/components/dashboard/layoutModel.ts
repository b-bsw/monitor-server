export const widths = {
  3: "col-span-3",
  4: "col-span-4",
  6: "col-span-6",
  8: "col-span-8",
  12: "col-span-12",
} as const;
export type Span = keyof typeof widths;
export const names = {
  uptime: "Uptime",
  machine: "Machine",
  processes: "Processes",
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
  uptime: 12,
  machine: 12,
  processes: 8,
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
  processes: "containers",
  temperature: "containers",
};
// Each group fills a row independently when a host lacks data or a panel is hidden.
const liveRows: PanelId[][] = [
  ["uptime", "machine"],
  ["cpu", "memory", "network", "power"],
  ["disk", "health", "ping"],
  ["processes", "temperature", "containers"],
  ["footer"],
];

function liveSpan(id: PanelId, count: number, size: Screen): Span {
  if (count === 1) return 12;
  if (count === 4) return 3;
  if (count === 3) return 4;
  if (size === "desktop" || size === "wide") {
    if (id === "temperature" || id === "processes") return 8;
    if (id === "containers") return 4;
  }
  return 6;
}

function builtins(local: boolean, tv: boolean) {
  const allowed = (id: PanelId) =>
    local
      ? id !== "temperature" && id !== "machine"
      : id !== "processes" && id !== "uptime" && (!tv || id !== "machine");
  if (tv)
    return (Object.keys(legacySpans) as PanelId[])
      .filter(allowed)
      .map((id) => ({ id, span: legacySpans[id], hidden: id === "power" }));
  return liveRows.flatMap((group) => {
    const ids = group.filter(allowed);
    return ids.map((id) => ({
      id,
      span: liveSpan(id, ids.length, "wide"),
      hidden: false,
    }));
  });
}
export const defaults = builtins(false, false);
const localDefaults = builtins(true, false);
export function cardsOf(
  view?: LayoutView,
  profile: "default" | "tv" = "default",
  local = false,
) {
  const base =
    profile === "tv" ? builtins(local, true) : local ? localDefaults : defaults;
  const saved = (view?.settings?.cards ?? []).filter((c) =>
    base.some((b) => b.id === c.id),
  );
  // A new identity strip belongs above existing machine layouts. Leave the
  // positions, widths and hidden state of every saved card untouched.
  if (
    base[0]?.id === "machine" &&
    saved.length &&
    !saved.some((c) => c.id === "machine")
  )
    saved.unshift(base[0]);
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
  const panels = new Set(visible.map((c) => c.id));
  const [identity, readings, checks, inventory, summary] = liveRows.map(
    (group) => group.filter((id) => panels.has(id)),
  );
  // On guests with no backend checks, keep the disk and the only reported
  // inventory panel side by side. Custom layouts bypass this grouping.
  const pair =
    checks.length === 1 &&
    checks[0] === "disk" &&
    inventory.length === 1 &&
    inventory[0] !== "processes";
  const rows = pair
    ? [identity, readings, [...checks, ...inventory], summary]
    : [identity, readings, checks, inventory, summary];
  for (const ids of rows) {
    // Split four readings into two pairs at laptop widths.
    const perRow = ids.length === 4 && limit === 3 ? 2 : limit;
    for (let start = 0; start < ids.length; start += perRow) {
      const cells = ids.slice(start, start + perRow);
      const pairedDisk = pair && cells[0] === "disk" && limit >= 3;
      for (const id of cells) {
        const span = pairedDisk
          ? id === "disk"
            ? 4
            : 8
          : liveSpan(id, cells.length, size);
        result.push({
          id,
          span,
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
    [defaults, localDefaults].some(
      (base) =>
        cards.length === base.length &&
        cards.every((c, i) => c.id === base[i].id && c.span === base[i].span),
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
        ["uptime", "cpu", "memory", "temperature", "containers"].includes(c.id)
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
    const partner =
      id === "containers" && cards.some((c) => c.id === "processes")
        ? "processes"
        : partners[id];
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
