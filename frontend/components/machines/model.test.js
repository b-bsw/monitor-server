import { expect, test } from "bun:test";
import { machineGroups, machineName, displayID, status } from "./model";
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
