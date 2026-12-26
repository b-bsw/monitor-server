import { test, expect } from "bun:test";
import { containerRows, coverage, initialFilters } from "./inventory";

const item = {
  id: "1234",
  name: "app",
  image: "nginx",
  running: true,
  ports: ["8080 → 80/tcp"],
  status: "Up",
};
const vm = {
  ID: "lab.qemu.101",
  Name: "web",
  Kind: "qemu",
  Cluster: "lab",
  Parent: "pve",
  Status: "running",
  sources: { docker: "local", podman: "lab.qemu.101" },
  docker: [item],
  podman: [{ ...item, running: false, status: "Exited" }],
  unavailable: {},
};
const lxc = {
  ...vm,
  ID: "lab.lxc.102",
  Kind: "lxc",
  Parent: "second",
  sources: { docker: "lab.lxc.102" },
  podman: undefined,
  unavailable: { podman: "permission denied" },
};
const off = {
  ...vm,
  ID: "linux.db",
  Kind: "linux",
  Cluster: "",
  Parent: "",
  sources: {},
  unavailable: { machine: "Disconnected" },
};
const nodes = [vm, lxc, off];

test("same names and IDs stay separate by runtime and machine", () => {
  expect(containerRows(nodes, initialFilters)).toHaveLength(3);
  expect(
    containerRows(nodes, {
      ...initialFilters,
      query: "8080",
      host: "lab / pve",
    }),
  ).toHaveLength(2);
  expect(
    containerRows(nodes, { ...initialFilters, query: "nginx", kind: "LXC" }),
  ).toHaveLength(1);
  expect(
    containerRows(nodes, { ...initialFilters, issues: true }).map(
      (row) => row.runtime,
    ),
  ).toEqual(["podman"]);
  expect(
    containerRows(nodes, {
      ...initialFilters,
      runtime: "docker",
      status: "Stopped",
    }),
  ).toHaveLength(0);
});
test("coverage is independent of stopped containers", () => {
  expect(coverage(nodes, initialFilters)).toHaveLength(2);
  expect(
    coverage(nodes, { ...initialFilters, runtime: "docker", cluster: "lab" }),
  ).toHaveLength(0);
  expect(coverage(nodes, { ...initialFilters, issues: true })).toHaveLength(0);
  expect(
    containerRows(nodes, { ...initialFilters, status: "Unavailable" }),
  ).toHaveLength(0);
});
