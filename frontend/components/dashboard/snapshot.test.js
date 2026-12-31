import { expect, test } from "bun:test";
import { healthScore, series, liveWindow } from "./snapshot";

const guest = {
  Updated: 600,
  Status: "up",
  State: "fresh",
  Values: { CPU: 0, RAM: 30, Disk: 60 },
  Docker: { containers: null },
};

test("the latest reading counts once and missing values stay missing", () => {
  const history = [
    { Time: 480, Values: { CPU: { Avg: 0 } } },
    { Time: 540, Values: { CPU: { Avg: 15 } } },
    { Time: 600, Values: { CPU: { Avg: 900 } } },
    { Time: 660, Values: { CPU: { Avg: 901 } } },
  ];
  expect(series(guest, history, "CPU")).toEqual([0, 15, 0]);
  expect(series(guest, history, "RAM")).toEqual([30]);
  expect(series(guest, history, "TX B/s")).toEqual([]);
});

test("stale or down machines have no live score or charts", () => {
  for (const change of [
    { State: "missing" },
    { State: "stale" },
    { Status: "down" },
  ]) {
    const machine = { ...guest, ...change };
    expect(healthScore(machine, [{ healthy: true }])).toBeNull();
    expect(series(machine, [], "CPU")).toEqual([]);
  }
});

test("a score uses available resources, containers and assigned checks", () => {
  expect(healthScore(guest, [])).toBe(70);
  expect(
    healthScore({ ...guest, State: "partial", Values: { CPU: 0 } }, []),
  ).toBe(100);
  expect(healthScore({ ...guest, Values: {} }, [])).toBeNull();
  const docker = {
    containers: [
      { status: "Up 2h", health: "unhealthy" },
      { status: "Up 2h", health: "healthy" },
    ],
  };
  expect(healthScore({ ...guest, Docker: docker }, [])).toBe(65);
  expect(healthScore({ ...guest, Docker: docker }, [{ healthy: false }])).toBe(
    52,
  );
  const local = { containers: [{ running: true }, { running: false }] };
  expect(healthScore({ ...guest, Local: local }, [])).toBe(65);
});

test("live graphs keep 60 seconds per ID and start over on reboot or fallback", () => {
  const n = { ...guest, ID: "a", Source: "live" };
  let window = new Map();
  for (let i = 0; i <= 70; i++) {
    window = liveWindow(window, [
      { ...n, Updated: 600 + i, UptimeSeconds: 100 + i },
      { ...n, ID: "b", Values: { CPU: 9 } },
    ]);
  }
  expect(window.get("a")).toHaveLength(60);
  expect(window.get("a")[0].Time).toBe(611);
  expect(window.get("b")).toHaveLength(1);
  expect(window.get("b")[0].Values.CPU.Avg).toBe(9);
  const duplicate = liveWindow(window, [
    { ...n, Updated: 670, UptimeSeconds: 170 },
  ]);
  expect(duplicate.get("a")).toHaveLength(60);
  expect(duplicate.has("b")).toBe(false);
  expect(
    liveWindow(window, [{ ...n, Updated: 671, UptimeSeconds: 0 }]).get("a"),
  ).toHaveLength(1);
  expect(liveWindow(window, [{ ...n, Source: "snapshot" }]).size).toBe(0);
  expect(liveWindow(window, [{ ...n, State: "stale" }]).size).toBe(0);
  expect(liveWindow(window, [{ ...n, Updated: 745 }]).get("a")).toHaveLength(1);
});
