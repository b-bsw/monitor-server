import { expect, test } from "bun:test";
import { apiFetch } from "./mock";
import { sample } from "./samples";
test("demo matches Beszel snapshot coverage and keeps missing reports distinct", async () => {
  const { nodes } = await apiFetch("/api/overview");
  expect(nodes).toHaveLength(9);
  expect(nodes.flatMap((n) => n.Docker.containers ?? [])).toHaveLength(17);
  expect(nodes.filter((n) => n.Docker.state === "not_reported")).toHaveLength(
    5,
  );
  const history = await apiFetch("/api/nodes/beszel.demo0/history?hours=24");
  expect(history).toHaveLength(1440);
  expect(history[1].Time - history[0].Time).toBe(60);
});
test("a node layout can override and reset to the shared demo layout", async () => {
  const shared = "/api/settings/dashboard/default";
  const node = shared + "?node=beszel.demo0";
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

test("live demo samples move every second without refreshing snapshot-only data", () => {
  const t = Date.UTC(2026, 11, 30, 0, 0, 1);
  const a = sample(t),
    b = sample(t + 1000);
  expect(b[0].UptimeSeconds - a[0].UptimeSeconds).toBe(1);
  expect(b[0].Updated - a[0].Updated).toBe(1);
  expect(b[0].Values.CPU).not.toBe(a[0].Values.CPU);
  expect(b[0].Docker.status_sampled_at).toBe(a[0].Docker.status_sampled_at);
  expect(b[6].Source).toBe("snapshot");
  expect(b[6].Updated).toBe(a[6].Updated);
  expect(b[8].UptimeSeconds).toBeNull();
});
