import { test, expect } from "bun:test";
import { arrange, cardsOf, defaults, layoutPath, names } from "./layoutModel";

const available = new Set(Object.keys(names));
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
test("built-in rows keep the current dashboard groups", () => {
  const grid = arrange(defaults, available, "wide");
  expect(grid.map((c) => c.row)).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 5]);
  expect(grid.map((c) => c.span)).toEqual([4, 4, 4, 6, 6, 6, 6, 4, 8, 12, 12]);
  expect(
    arrange(defaults, available, "phone").every((c) => c.span === 12),
  ).toBe(true);
});
test("an absent sibling frees the full row without changing saved widths", () => {
  const visible = new Set(available);
  visible.delete("containers");
  const grid = arrange(defaults, visible, "desktop");
  expect(grid.find((c) => c.id === "processes").span).toBe(12);
  expect(defaults.find((c) => c.id === "processes").span).toBe(8);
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
  expect(grid.slice(0, 3).map((c) => [c.id, c.row])).toEqual([
    ["disk", 0],
    ["cpu", 0],
    ["uptime", 1],
  ]);
  expect(grid.some((c) => c.id === "memory")).toBe(false);
  expect(cards).toHaveLength(defaults.length);
  expect(cards[0].hidden).toBe(true);
});
test("profile and scope are independent", () => {
  expect(layoutPath("tv")).toBe("/api/settings/dashboard/tv");
  expect(layoutPath("default", "lab.qemu.100")).toBe(
    "/api/settings/dashboard/default?node=lab.qemu.100",
  );
});
