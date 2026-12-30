import { expect, test } from "bun:test";
import { healthScore, series } from "./snapshot";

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
