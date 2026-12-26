import { expect, test } from "bun:test";
import { isMetrics, isServices } from "../lib/readings";
import { apiFetch } from "./mock";
import { machines, sample } from "./samples";

test("demo snapshots match the live dashboard data contract", () => {
  for (const machine of machines) {
    const { metrics, services } = sample(machine, "Normal", 1);
    expect(isMetrics(metrics)).toBe(true);
    expect(isServices(services)).toBe(true);
    expect(metrics.cpu.per_core).toHaveLength(metrics.cpu.cores);
    expect(sample(machine, "Normal", 2).metrics.cpu).not.toEqual(metrics.cpu);
  }
});

test("demo inventory, guest readings and history work without backend access", async () => {
  const overview = await apiFetch("/api/overview");
  expect(overview.nodes.map((n) => n.Kind)).toEqual([
    "backend",
    "node",
    "qemu",
    "lxc",
    "linux",
    "qemu",
    "lxc",
  ]);
  const vm = await apiFetch("/api/nodes/lab.qemu.101");
  expect(vm.Values.CPU).toBeGreaterThan(85);
  const points = await apiFetch("/api/nodes/lab.qemu.101/history?hours=24");
  expect(points).toHaveLength(1440);
  expect(points[1].Time - points[0].Time).toBe(60);
  await expect(apiFetch("/api/unknown")).rejects.toThrow("Unavailable in demo mode");
});

test("a node layout can override and reset to the shared demo layout", async () => {
  const shared = "/api/settings/dashboard/default";
  const node = shared + "?node=local";
  const save = (path, cards) =>
    apiFetch(path, {
      method: "PUT",
      body: JSON.stringify({ version: 0, settings: { cards } }),
    });
  await save(shared, [{ id: "cpu" }]);
  await save(node, [{ id: "memory" }]);
  expect((await apiFetch(node)).source).toBe("node");
  const reset = await apiFetch(node, { method: "DELETE" });
  expect(reset.settings.cards).toEqual([{ id: "cpu" }]);
  await apiFetch(shared, { method: "DELETE" });
});

test("fleet demo covers Podman, missing reports, SMART and separate capacity", async () => {
  const containers = await apiFetch("/api/overview/containers");
  const db = containers.nodes.find((n) => n.ID === "linux.db");
  expect(db.docker).toHaveLength(0);
  expect(db.podman[0].running).toBe(false);
  const storage = await apiFetch("/api/overview/storage");
  expect(storage.nodes.find((n) => n.ID === "linux.db").devices[1].passed).toBe(false);
  const vm = storage.nodes.find((n) => n.ID === "lab.qemu.105");
  expect(vm.unavailable.machine).toBe("Agent required");
  expect(vm.capacity.used).toBeUndefined();
  expect(storage.nodes.find((n) => n.Status === "stopped").filesystems).toBeUndefined();
  expect(storage.pools).toHaveLength(1);
});
