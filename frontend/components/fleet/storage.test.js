import { test, expect } from "bun:test";
import { initialFilters } from "./inventory";
import { level, storageRows, usage } from "./storageModel";

const node = {
  ID: "lab.node.pve",
  Name: "pve",
  Kind: "node",
  Parent: "pve",
  Cluster: "lab",
  devices: [{ name: "a", passed: false }, { name: "b" }],
  filesystems: [
    { path: "/", total: 100, used: 78 },
    { path: "/bind", total: 100, used: 78 },
  ],
};
const vm = {
  ID: "lab.qemu.101",
  Name: "db",
  Kind: "qemu",
  Parent: "pve",
  Cluster: "lab",
  capacity: { total: 120 },
  devices: [{ name: "vda", media: "SSD" }],
};
const data = {
  nodes: [node, vm],
  pools: [
    {
      Cluster: "lab",
      Hosts: ["other", "pve"],
      Name: "pool",
      Shared: true,
      capacity: { total: 100, used: 90 },
    },
  ],
};
test("storage levels respect boundary values and unknown usage", () => {
  expect([undefined, 75, 75.1, 90, 91].map(level)).toEqual([
    "Unknown",
    "Normal",
    "Warning",
    "Warning",
    "Critical",
  ]);
  expect(usage(vm.capacity)).toBeUndefined();
  expect(usage({ total: 100, used: 0 })).toBe(0);
});
test("shared pool stays one row, guest disk stays virtual and bind mounts remain separate", () => {
  const result = storageRows(data, { ...initialFilters, host: "lab / pve" });
  expect(result.pools).toHaveLength(1);
  expect(result.mounts).toHaveLength(2);
  expect(result.devices.map((item) => item.virtual)).toEqual([
    false,
    false,
    true,
  ]);
  expect(
    storageRows(data, { ...initialFilters, kind: "VM" }).pools,
  ).toHaveLength(0);
});
test("issues include high usage and failed SMART but exclude unknowns", () => {
  const result = storageRows(data, { ...initialFilters, issues: true });
  expect(result.devices.map(({ d }) => d.name)).toEqual(["a"]);
  expect(result.resources).toHaveLength(0);
  expect(result.mounts).toHaveLength(2);
  expect(
    storageRows(data, { ...initialFilters, query: "db" }).devices,
  ).toHaveLength(1);
});
