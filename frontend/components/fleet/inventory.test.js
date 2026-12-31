import { test, expect } from "bun:test";
import { problem, live, diskIssue, coverage } from "./inventory";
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
