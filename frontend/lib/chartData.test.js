import { expect, test } from "bun:test";
import { breakGaps, formatMetric } from "./chartData";

test("a long outage or explicit power gap breaks the path and keeps both sides", () => {
  const samples = [
    { x: 0, watts: 0 },
    { x: 1000, watts: 10 },
    { x: 5000, watts: 20 },
    { x: 6000, watts: 5, gap: 1 },
  ];
  expect(breakGaps(samples, 2500, (row) => row.gap)).toEqual([
    samples[0],
    samples[1],
    { x: 3000 },
    samples[2],
    { x: 5500 },
    samples[3],
  ]);
});

test("history and details use the same measurement units", () => {
  expect(formatMetric("RX B/s", 2048)).toBe("2.0 KB/s");
  expect(formatMetric("RAM used bytes", 1048576)).toBe("1 MB");
  expect(formatMetric("Disk total GiB", 20.56)).toBe("20.56 GiB");
  expect(formatMetric("Disk /var", 0)).toBe("0.0%");
  expect(formatMetric("core_0 °C", 48)).toBe("48.0 °C");
  expect(formatMetric("CPU", NaN)).toBe("—");
});
