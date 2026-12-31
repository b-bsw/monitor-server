import { test, expect } from "bun:test";
import {
  arrange,
  cardsOf,
  defaults,
  layoutPath,
  names,
  sameLayout,
} from "./layoutModel";

const available = new Set(Object.keys(names));
test("reverting edits keeps an inherited layout linked to its source", () => {
  for (const profile of ["default", "tv"]) {
    const original = cardsOf(
      { source: "builtin", settings: { cards: [] } },
      profile,
    );
    const copy = original.map((card) => ({ ...card }));
    const first = copy[0];
    expect(sameLayout(copy, original)).toBe(true);
    first.hidden = !first.hidden;
    expect(sameLayout(copy, original)).toBe(false);
    first.hidden = !first.hidden;
    expect(sameLayout(copy, original)).toBe(true);
    expect(sameLayout(copy.slice(1), original)).toBe(false);
    expect(sameLayout([...copy].reverse(), original)).toBe(false);
    expect(
      sameLayout([{ ...first, span: 8 }, ...copy.slice(1)], original),
    ).toBe(false);
  }
});

test("Power starts visible on the dashboard and respects saved visibility", () => {
  const previous = defaults.filter((card) => card.id !== "power");
  const upgraded = cardsOf({ settings: { cards: previous } });
  expect(upgraded.at(-1).id).toBe("footer");
  expect(upgraded.find((card) => card.id === "power")?.hidden).toBe(false);
  expect(cardsOf(undefined, "tv").find((c) => c.id === "power")?.hidden).toBe(
    true,
  );
  const hidden = upgraded.map((card) =>
    card.id === "power" ? { ...card, hidden: true } : card,
  );
  const saved = cardsOf({ settings: { cards: hidden } });
  expect(
    arrange(saved, available, "wide").filter((card) => card.id === "power"),
  ).toHaveLength(0);
  expect(
    cardsOf({ settings: { cards: upgraded } }, "tv").find(
      (c) => c.id === "power",
    )?.hidden,
  ).toBe(false);
});
test("Live shows machine identity, readings, checks, workloads and health", () => {
  const grid = arrange(defaults, available, "wide");
  expect(grid.map((c) => c.id)).toEqual([
    "machine",
    "cpu",
    "memory",
    "network",
    "power",
    "disk",
    "health",
    "ping",
    "temperature",
    "containers",
    "footer",
  ]);
  expect(grid.map((c) => c.row)).toEqual([0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4]);
  expect(grid.map((c) => c.span)).toEqual([12, 3, 3, 3, 3, 4, 4, 4, 8, 4, 12]);
  expect(
    arrange(defaults, available, "phone").every((c) => c.span === 12),
  ).toBe(true);
});

test("Live fills each row across sizes and when guests lack panels", () => {
  const guest = new Set([
    "machine",
    "cpu",
    "memory",
    "network",
    "power",
    "disk",
    "footer",
  ]);
  for (const size of ["phone", "tablet", "medium", "desktop", "wide"]) {
    for (const source of [available, guest]) {
      const grid = arrange(defaults, source, size);
      const widths = [];
      for (const { row, span } of grid) widths[row] = (widths[row] ?? 0) + span;
      expect(widths.every((width) => width === 12)).toBe(true);
    }
  }
  const laptop = arrange(defaults, available, "desktop");
  expect(laptop.slice(1, 5).map((c) => c.span)).toEqual([6, 6, 6, 6]);
});

test("TV and saved legacy profiles keep their own layout", () => {
  const tv = cardsOf(undefined, "tv");
  expect(arrange(tv, available, "wide").map((c) => c.span)).toEqual([
    6, 6, 6, 6, 6, 6, 4, 8, 12,
  ]);
  const legacy = tv.map((c) => ({ ...c, hidden: false }));
  const saved = cardsOf({ settings: { cards: legacy } });
  expect(saved[0].id).toBe("machine");
  expect(saved.slice(1)).toEqual(legacy);
  expect(arrange(saved, available, "wide").map((c) => c.row)).toEqual([
    0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6,
  ]);
});

test("an absent sibling frees the full row without changing saved widths", () => {
  const visible = new Set(available);
  visible.delete("containers");
  const grid = arrange(defaults, visible, "desktop");
  expect(grid.find((c) => c.id === "temperature").span).toBe(12);
  expect(defaults.find((c) => c.id === "temperature").span).toBe(8);
});
test("custom order and hidden cards survive fallback for new panels", () => {
  const cards = cardsOf({
    settings: {
      cards: [
        { id: "memory", span: 6, hidden: true },
        { id: "disk", span: 8, hidden: false },
        { id: "cpu", span: 4, hidden: false },
      ],
    },
  });
  const grid = arrange(cards, available, "wide");
  expect(grid.slice(0, 4).map((c) => [c.id, c.row])).toEqual([
    ["machine", 0],
    ["disk", 1],
    ["cpu", 1],
    ["network", 2],
  ]);
  expect(grid.some((c) => c.id === "memory")).toBe(false);
  expect(cards).toHaveLength(defaults.length);
  expect(cards[1].hidden).toBe(true);
});
test("profile and scope are independent", () => {
  expect(layoutPath("tv")).toBe("/api/settings/dashboard/tv");
  expect(layoutPath("default", "beszel.example")).toBe(
    "/api/settings/dashboard/default?node=beszel.example",
  );
});
test("Local restores the standalone cards without adding them to Beszel", () => {
  const local = cardsOf(undefined, "default", true);
  expect(local.map((c) => c.id)).toEqual([
    "uptime",
    "cpu",
    "memory",
    "network",
    "power",
    "disk",
    "health",
    "ping",
    "processes",
    "containers",
    "footer",
  ]);
  expect(defaults.some((c) => c.id === "uptime" || c.id === "processes")).toBe(
    false,
  );
  const visible = new Set(local.map((c) => c.id));
  visible.delete("containers");
  expect(
    arrange(local, visible, "wide").find((c) => c.id === "processes").span,
  ).toBe(12);
});

test("guest disk shares the row with Docker or temperature when checks are absent", () => {
  for (const sibling of ["containers", "temperature"]) {
    const visible = new Set(["machine", "disk", sibling, "footer"]);
    for (const size of ["wide", "desktop", "medium", "tablet", "phone"]) {
      const rows = arrange(defaults, visible, size);
      const [disk, other] = rows.slice(1, 3);
      expect(disk.id).toBe("disk");
      expect(other.id).toBe(sibling);
      expect(disk.row === other.row).toBe(size !== "phone");
      expect(disk.span + other.span).toBe(size === "phone" ? 24 : 12);
    }
  }
});

test("an older custom layout gains a single machine card and keeps saved choices", () => {
  const original = defaults
    .filter((card) => card.id !== "machine")
    .reverse()
    .map((card) => ({ ...card, hidden: card.id === "power" }));
  const updated = cardsOf({ settings: { cards: original } });
  expect(updated[0].id).toBe("machine");
  expect(updated.slice(1)).toEqual(original);
  const hidden = updated.map((card) => ({
    ...card,
    hidden: card.id === "machine",
  }));
  expect(cardsOf({ settings: { cards: hidden } })).toEqual(hidden);
});
