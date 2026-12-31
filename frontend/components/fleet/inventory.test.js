import { test, expect } from "bun:test";
import {
  alertsByMachine,
  problem,
  live,
  diskIssue,
  coverage,
} from "./inventory";
test("distinguish missing data, no containers and faults", () => {
  expect(problem({ health: "none", status: "Up 33 minutes" })).toBe(false);
  expect(problem({ health: "unhealthy", status: "Up 1 hour" })).toBe(true);
  expect(problem({ health: "none", status: "Exited (0)" })).toBe(true);
  expect(
    coverage(
      [null, [], [{}]].map((containers) => ({ Docker: { containers } })),
    ),
  ).toEqual({ count: 1, reporting: 2 });
  expect(live({ State: "stale", Status: "up" })).toBe(false);
  expect(diskIssue({ Values: { Disk: 75 } })).toBe(false);
  expect(diskIssue({ Values: { Disk: 75.01 } })).toBe(true);
});

test("unreported Docker state is neither an exit nor a failed health check", () => {
  expect(problem({ status: "", health: "" })).toBe(false);
  expect(problem({ status: "", health: "unhealthy" })).toBe(true);
});

test("guest bells share only their physical host's CPU temperature incident", () => {
  const thermal = {
    Key: "beszel.h/cpu_temperature",
    Unit: "°C",
    Value: 90,
    Threshold: 85,
  };
  const cpu = { Key: "beszel.h/CPU" };
  const own = { Key: "beszel.vm/RAM" };
  const alerts = [thermal, cpu, own];
  const guest = (id, host) => ({
    ID: "beszel." + id,
    Status: "up",
    State: "fresh",
    Hardware: {
      cpu_details: {
        temperature_scope: "pve_host",
        temperature_host_id: host,
        temperature_c: 90,
      },
    },
  });
  const result = alertsByMachine(alerts, [
    guest("vm", "h"),
    guest("ct", "h"),
    guest("other", "h2"),
    { ...guest("down", "h"), Status: "down" },
  ]);
  expect(result.get("beszel.h")).toEqual([thermal, cpu]);
  expect(result.get("beszel.vm")).toEqual([own, thermal]);
  expect(result.get("beszel.ct")).toEqual([thermal]);
  expect(result.has("beszel.other")).toBe(false);
  expect(result.has("beszel.down")).toBe(false);
  expect(alerts).toHaveLength(3);
});
