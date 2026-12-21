import { expect, test } from "bun:test";
import { isMetrics, isServices, readingAge, readingTime } from "./readings";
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

test("passkey names use the server's trimmed 100 code point limit", () => {
  expect(passkeyNameError("   ")).toBeTruthy();
  expect(passkeyNameError("  " + "🔑".repeat(100) + "  ")).toBe("");
  expect(passkeyNameError("鍵".repeat(101))).toBeTruthy();
  expect(passkeyNameError("خادم 🗝️ เครื่องหลัก")).toBe("");
});
