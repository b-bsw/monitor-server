import { expect, test } from "bun:test";
import { isMetrics, isServices, readingAge, readingTime } from "./readings";
import { appendSample } from "../hooks/useSampleHistory";
import { formatBytes, formatBps } from "./format";
import { passkeyNameError } from "./auth";

test("staleness starts after 20 seconds, with no negative age on clock skew", () => {
  expect(readingAge(30000, 10000)).toEqual({ seconds: 20, stale: false });
  expect(readingAge(31000, 10000)).toEqual({ seconds: 21, stale: true });
  expect(readingAge(1000, 2000).seconds).toBe(0);
  expect(readingAge(30000).seconds).toBeNull();
  const machine = { Agent: "connected", Seen: 8, Updated: 4 };
  expect(readingTime(machine)).toBe(8000);
  expect(readingTime({ ...machine, Agent: "disconnected" })).toBe(4000);
});

test("a repeated value is a sample, a repeated snapshot is not", () => {
  const readings = [30, 30, 30, 30, 80, 30, 30, 30];
  let history = { key: 0, values: [] };
  for (const reading of readings) {
    const key = {};
    history = appendSample(history, key, reading);
    expect(appendSample(history, key, reading)).toBe(history);
  }
  expect(history.values).toEqual(readings);
  for (let i = 1; i <= 100; i++) history = appendSample(history, i, i);
  expect(history.values).toEqual(Array.from({ length: 60 }, (_, i) => 41 + i));
});

test("malformed responses cannot refresh readings, nil Go slices are valid", () => {
  const metrics = {
    cpu: { usage_percent: 0, cores: 4 },
    ram: { used_percent: 0, used: 0, total: 0 },
    uptime: { days: 0, hours: 0, minutes: 0 },
    disks: null,
    network: [],
    processes: null,
  };
  expect(isMetrics(metrics)).toBe(true);
  for (const data of [
    null,
    {},
    { ...metrics, cpu: {} },
    { ...metrics, load: {} },
    { ...metrics, processes: [null] },
    { ...metrics, network: [{}] },
  ]) {
    expect(isMetrics(data)).toBe(false);
  }
  expect(isServices({ errors: {}, containers: null, health: [] })).toBe(true);
  expect(isServices({ errors: {}, containers: [{}], health: [] })).toBe(false);
});

test("byte formatting stays meaningful for unavailable, tiny and huge values", () => {
  expect(formatBytes(NaN)).toBe("—");
  expect(formatBytes(-1)).toBe("—");
  expect(formatBytes(0.5)).toBe("0.5 B");
  expect(formatBytes(1024 ** 5)).toBe("1 PB");
  expect(formatBps(1024 ** 3)).toBe("1 GB/s");
});

test("passkey names use the server's trimmed 100 code point limit", () => {
  expect(passkeyNameError("   ")).toBeTruthy();
  expect(passkeyNameError("  " + "🔑".repeat(100) + "  ")).toBe("");
  expect(passkeyNameError("鍵".repeat(101))).toBeTruthy();
  expect(passkeyNameError("خادم 🗝️ เครื่องหลัก")).toBe("");
});
