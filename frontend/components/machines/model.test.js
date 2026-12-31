import { expect, test } from "bun:test";
import {
  machineGroups,
  machineName,
  displayID,
  status,
  uptimeLabel,
  sourceLabel,
} from "./model";
test("labels never replace Beszel identity", () => {
  const n = {
    Name: "app-VM101",
    ID: "beszel.abc",
    Kind: "VM",
    Status: "up",
    State: "missing",
  };
  expect(machineName(n)).toBe("app");
  expect(displayID(n)).toBe("VM 101");
  expect(machineGroups([n])[0].items[0].ID).toBe("beszel.abc");
  expect(status(n)).toBe("missing");
  expect(status({ ...n, Status: "down" })).toBe("down");
});

test("uptime follows the reported machine including reboots, outages and zero", () => {
  const n = {
    Status: "up",
    State: "fresh",
    Source: "live",
    UptimeSeconds: 192094,
  };
  expect(uptimeLabel(n)).toBe("2d 05h 21m 34s");
  expect(uptimeLabel({ ...n, UptimeSeconds: 0 })).toBe("00h 00m 00s");
  for (const change of [
    { Status: "down" },
    { State: "missing" },
    { State: "stale" },
    { UptimeSeconds: null },
    { UptimeSeconds: -1 },
  ]) {
    expect(uptimeLabel({ ...n, ...change })).toBe("—");
  }
  expect(sourceLabel(n)).toBe("Live");
  expect(sourceLabel({ ...n, Source: "snapshot" })).toBe("Snapshot");
  expect(sourceLabel({ ...n, Source: "stale" })).toBe("Stale");
});
