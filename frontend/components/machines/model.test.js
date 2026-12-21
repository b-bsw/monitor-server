import { expect, test } from "bun:test";
import {
  compareNames,
  initialMachine,
  inventory,
  localLabel,
  machineGroups,
  machineKeywords,
  machineName,
  navigation,
  vmid,
} from "./model";

const sample = [
  {
    ID: "lab.lxc.104",
    Kind: "lxc",
    Name: "monitor-server",
    Parent: "pve",
    LocalIPs: ["10.0.0.4"],
  },
  { ID: "lab.lxc.99", Kind: "lxc", Name: "db", Parent: "pve" },
  { ID: "lab.qemu.101", Kind: "qemu", Name: "app", Parent: "pve" },
  { ID: "lab.node.pve", Kind: "node", Name: "pve" },
  { ID: "prod.qemu.101", Kind: "qemu", Name: "app" },
  { ID: "linux.web", Kind: "linux", Name: "debian" },
  { ID: "local", Kind: "backend", Name: "a3f253aa7b63" },
];
test("hide Docker-generated local names and preserve explicit aliases and real hostnames", () => {
  expect(localLabel("a3f253aa7b63")).toBe("Monitor Server");
  expect(localLabel("a".repeat(64))).toBe("Monitor Server");
  expect(localLabel("nas-01")).toBe("nas-01");
  expect(inventory(sample, "Rack 1")[0].Name).toBe("Rack 1");
  expect(sample.at(-1).Name).toBe("a3f253aa7b63");
  expect(inventory([], "")[0].ID).toBe("local");
});
test("group by cluster and kind, order VMIDs numerically and keep duplicate VMIDs separate", () => {
  const groups = machineGroups(inventory(sample, ""));
  expect(groups.map((group) => group.heading)).toEqual([
    "Local",
    "Proxmox · lab",
    "Virtual machines · lab",
    "LXC containers · lab",
    "Virtual machines · prod",
    "Linux servers",
  ]);
  expect(groups[3].items.map(vmid)).toEqual(["99", "104"]);
  expect(
    machineName({ ID: "lab.lxc.100", Name: "lab.lxc.100", Kind: "lxc" }),
  ).toBe("Container");
  const words = machineKeywords(sample[0]);
  for (const term of [
    "monitor-server",
    "10.0.0.4",
    "lab.lxc.104",
    "pve",
    "LXC 104",
  ])
    expect(words).toContain(term);
});
test("a link combines picker entries only while the explicit Proxmox target exists", () => {
  const machines = inventory(sample, "monitor-server");
  expect(navigation(machines, "").choices).toHaveLength(machines.length);
  expect(navigation(machines, "linux.web").linked).toBeUndefined();
  expect(navigation(machines, "lab.lxc.404").choices[0].ID).toBe("local");
  const { linked, choices } = navigation(machines, "lab.lxc.104");
  expect(linked.ID).toBe("lab.lxc.104");
  expect(choices.map((n) => n.ID)).not.toContain("local");
  expect(choices).toContain(linked);
  expect(machines[0].ID).toBe("local");
});
test("default machine falls back to Local when missing and supports Linux-only installations", () => {
  expect(initialMachine(sample, "lab.node.pve")).toBe("lab.node.pve");
  expect(initialMachine(sample, "lab.qemu.404")).toBe("local");
  const standalone = inventory(
    sample.filter((n) => n.Kind === "linux"),
    "",
  );
  expect(initialMachine(standalone, "linux.web")).toBe("linux.web");
  expect(machineGroups(standalone).map((g) => g.heading)).toEqual([
    "Local",
    "Linux servers",
  ]);
});

test("overview sorts by display name including aliases and breaks ties by ID", () => {
  const nodes = inventory(
    [
      { ID: "lab.lxc.104", Name: "Zebra" },
      { ID: "lab.lxc.105", Name: "Alpha" },
      { ID: "lab.lxc.106", Name: "alpha" },
      { ID: "db10", Name: "" },
    ],
    "db2",
  );
  expect(nodes.sort(compareNames).map((n) => n.ID)).toEqual([
    "lab.lxc.105",
    "lab.lxc.106",
    "local",
    "db10",
    "lab.lxc.104",
  ]);
});
