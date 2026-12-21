import { expect, test } from "bun:test";
import { chartColors, usageLineColor, usageRingColor } from "./chartColors";

test("usage rings change color only above each documented threshold", () => {
  const { green, blue, yellow, red } = chartColors;
  expect([0, 50, 50.1, 75, 75.1, 90, 90.1, 100].map(usageRingColor)).toEqual([
    green, green, blue, blue, yellow, yellow, red, red,
  ]);
});

test("CPU and memory lines keep their own colors and stay yellow above 75%", () => {
  expect(usageLineColor("cpu", 75)).toBe(chartColors.blue);
  expect(usageLineColor("memory", 75)).toBe(chartColors.green);
  for (const metric of ["cpu", "memory"]) {
    expect(usageLineColor(metric, 75.1)).toBe(chartColors.yellow);
    expect(usageLineColor(metric, 100)).toBe(chartColors.yellow);
  }
});
