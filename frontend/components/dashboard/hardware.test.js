import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { sample } from "../../demo/samples";
import { CpuCoresPanel } from "./CpuCoresPanel";
import { MemoryDetails } from "./MemoryDetails";
import { DiskDetails } from "./DiskDetails";
import { HardwareDetails } from "./HardwareDetails";
import {
  cpuReadings,
  filesystems,
  hasHardware,
  historyHref,
  memoryReadings,
  primaryDisk,
} from "./hardware";

const render = (component, node) =>
  renderToStaticMarkup(createElement(component, { node }));
const nodes = sample(Date.UTC(2026, 11, 30));
const legacy = nodes[8];
const local = {
  ...legacy,
  Local: {
    cpu: {
      cores: 2,
      per_core: [0, 100],
      usage_percent: 50,
      details: { times: { idle: 50 } },
    },
    cpu_temp: { available: true, celsius: 0 },
    load: { load1: 0, load5: 1, load15: 2 },
    ram: {
      total: 4096,
      used: 1024,
      free: 2048,
      used_percent: 25,
      speed: { rates_mts: [2400], rated: true },
    },
    swap: { total: 0, used: 0, free: 0, used_percent: 0 },
    disks: [
      {
        path: "/",
        device: "/dev/root",
        filesystem: "ext4",
        used_percent: 25,
        total: 2048,
        used: 512,
        free: 1400,
        inodes_total: 80,
        inodes_free: 0,
      },
      {
        path: "/srv",
        device: "/dev/root",
        used_percent: 25,
        total: 2048,
        used: 512,
        free: 1400,
      },
    ],
  },
  ID: "local",
  Source: "local",
  Values: { CPU: 50, RAM: 25, Disk: 25 },
};

test("Local uses its own samples and preserves free space, zero and distinct mounts", () => {
  expect(cpuReadings(local)).toMatchObject({
    cores: [0, 100],
    times: { idle: 50 },
    temperature: 0,
    sensors: [{ name: "Reported temperature", celsius: 0 }],
  });
  expect(memoryReadings(local)).toMatchObject({
    ram: { free_bytes: 2048 },
    swap: { total_bytes: 0 },
  });
  expect(filesystems(local)).toMatchObject([
    { path: "/", inodes_free: 0, free_bytes: 1400 },
    { path: "/srv" },
  ]);
  expect(render(MemoryDetails, local)).toContain("2400 MT/s");
  expect(render(DiskDetails, local)).toContain("/srv");
});

test("failed collectors are independent and never display default readings", () => {
  const errors = { cores: "failed", swap: "failed", load: "failed" };
  const n = { ...local, Local: { ...local.Local, errors } };
  expect(cpuReadings(n).cores).toBeUndefined();
  expect(cpuReadings(n).load).toBeUndefined();
  expect(memoryReadings(n).swap).toBeUndefined();
  expect(hasHardware(n, "cpu")).toBe(true);
  expect(render(CpuCoresPanel, n)).toContain("CPU time");
  for (const [panel, key] of [
    ["cpu", "cpu"],
    ["memory", "ram"],
    ["disk", "disk"],
  ]) {
    expect(
      hasHardware(
        { ...local, Local: { ...local.Local, errors: { [key]: "failed" } } },
        panel,
      ),
    ).toBe(false);
  }
});

test("aggregate-only Beszel opens Overview without inventing cores from sensors or calculating free space", () => {
  const machine = { ...legacy, Temperatures: { core_0: 0, core_1: null } };
  for (const panel of ["cpu", "memory", "disk"])
    expect(hasHardware(machine, panel)).toBe(true);
  const html = render(CpuCoresPanel, machine);
  expect(html).toContain("Per-core usage was not reported");
  expect(html).not.toContain('aria-label="CPU 0"');
  expect(cpuReadings(machine).sensors[0].celsius).toBe(0);
  expect(memoryReadings(machine).ram.free_bytes).toBeUndefined();
  expect(primaryDisk(machine).free_bytes).toBeUndefined();
  expect(primaryDisk(machine).total_bytes).toBe(50 * 1024 ** 3);
  expect(filesystems(machine)).toEqual([]);
  expect(render(DiskDetails, machine)).toContain("Primary disk");
});

test("all logical CPUs retain their indices on live guests and large hosts", () => {
  for (const [i, count] of [
    [2, 1],
    [0, 6],
    [1, 16],
    [4, 64],
    [7, 128],
  ]) {
    const html = render(CpuCoresPanel, nodes[i]);
    expect(html.match(/aria-label="CPU [0-9]+"/g)).toHaveLength(count);
    expect(html).toContain('aria-label="CPU ' + (count - 1) + '"');
  }
  const next = sample(Date.UTC(2026, 11, 30, 0, 0, 1));
  expect(cpuReadings(next[0]).cores).not.toEqual(cpuReadings(nodes[0]).cores);
  expect(cpuReadings(next[6]).cores).toEqual(cpuReadings(nodes[6]).cores);
});

test("partial hardware readings retain real zeros and gaps and discard invalid percentages", () => {
  const n = {
    ...nodes[3],
    Values: {},
    Hardware: {
      cpu_per_core_percent: [0, null, -1, 101, NaN, 100],
      swap: { total_bytes: 0 },
      filesystems: [{ path: "/" }],
    },
  };
  for (const panel of ["cpu", "memory", "disk"])
    expect(hasHardware(n, panel)).toBe(true);
  const html = render(CpuCoresPanel, n);
  expect(html.match(/aria-label="CPU [0-9]+"/g)).toHaveLength(2);
  expect(html).toContain('aria-label="CPU 5"');
  expect(html).toContain('aria-valuenow="0"');
  expect(html).not.toContain("NaN");
  expect(memoryReadings(n).swap.total_bytes).toBe(0);
});

test("no hardware action survives a down, missing or expired reading", () => {
  for (const change of [
    { Status: "down" },
    { State: "stale" },
    { State: "missing" },
  ]) {
    for (const panel of ["cpu", "memory", "disk"])
      expect(hasHardware({ ...nodes[0], ...change }, panel)).toBe(false);
  }
});

test("history targets this machine’s aggregate metric, falling back to available units", () => {
  for (const n of [local, ...nodes]) {
    for (const [panel, key] of [
      ["cpu", "CPU"],
      ["memory", "RAM"],
      ["disk", "Disk"],
    ]) {
      expect(historyHref(n, panel)).toBe(
        "/dashboard?node=" + n.ID + "&tab=History&metric=" + key,
      );
    }
  }
  const n = {
    ...legacy,
    Values: { "RAM used bytes": 0, "Disk total GiB": 80 },
  };
  expect(historyHref(n, "memory")).toEndWith("metric=RAM%20used%20bytes");
  expect(historyHref(n, "disk")).toEndWith("metric=Disk%20total%20GiB");
});

test("hardware details render in the dashboard with a collapse control and matching history", () => {
  for (const node of [local, nodes[0], legacy]) {
    for (const [panel, name] of [
      ["cpu", "CPU"],
      ["memory", "Memory"],
      ["disk", "Disk"],
    ]) {
      const html = renderToStaticMarkup(
        createElement(HardwareDetails, {
          node,
          panel,
          onCollapse: () => {},
        }),
      );
      expect(html).toContain('role="region"');
      expect(html).toContain('id="' + panel + '-details"');
      expect(html).toContain('aria-labelledby="' + panel + '-heading"');
      expect(html).toContain('aria-label="Collapse ' + name + ' details"');
      expect(html).toContain(
        'href="' + historyHref(node, panel).replaceAll("&", "&amp;") + '"',
      );
      expect(html).not.toContain('role="dialog"');
    }
  }
});

test("Beszel 1.3 separates CPU readings from general sensors and includes the time breakdown", () => {
  const node = nodes[7];
  const { temperature, sensors, times, load } = cpuReadings(node);
  expect(temperature).toBe(47);
  expect(sensors).toContainEqual({ name: "core_1", celsius: 46 });
  expect(sensors.some((s) => s.name === "nvme")).toBe(false);
  expect(times.idle).toBe(100 - node.Values.CPU);
  expect(times.steal).toBe(0);
  expect(load.load15).toBe(0.35);
  const cpu = render(CpuCoresPanel, {
    ...node,
    Hardware: { ...node.Hardware, cpu_per_core_percent: undefined },
  });
  expect(cpu).toContain("Demo Server CPU");
  expect(cpu).toContain("47.0 °C");
  expect(cpu).toContain("CPU time");
});

test("guest RAM shows the reported remainder, cache and the origin of DIMM speeds", () => {
  const node = nodes[1];
  const memory = render(MemoryDetails, node);
  expect(memory).toContain("Remaining");
  expect(memory).toContain("Buffer / cache");
  expect(memory).toContain("512 MB");
  expect(memory).toContain("ZFS ARC");
  expect(memory).toContain("0 B");
  expect(memory).toContain("rated · Proxmox host");
  expect(memory).not.toContain(">Free<");
  expect(render(MemoryDetails, nodes[7])).not.toContain("Proxmox host");
  expect(memoryReadings(nodes[2]).swap.used_percent).toBeUndefined();
});

test("disk I/O is independent of root and per-mount inode and capacity readings", () => {
  const node = nodes[0];
  const disk = render(DiskDetails, {
    ...node,
    Hardware: {
      ...node.Hardware,
      disk: {
        ...node.Hardware.disk,
        read_bytes_per_second: 0,
        write_bytes_per_second: 2048,
      },
    },
  });
  expect(disk).toContain("0 B/s");
  expect(disk).toContain("2.0 KB/s");
  expect(disk).toContain("/dev/vda1");
  expect(disk).toContain("23.7%");
  expect(filesystems(node)[0].available_bytes).toBeLessThan(
    filesystems(node)[0].free_bytes,
  );
  expect(filesystems(node)[0].inodes.used).toBe(776800);
  expect(primaryDisk(node).total_bytes).toBe(50 * 1024 ** 3);
});

test("VM and LXC thermal sources follow the explicit host scope independently of guest usage", () => {
  for (const node of [nodes[1], nodes[2]]) {
    const usage = cpuReadings(node);
    expect(usage.cores).toHaveLength(node.Hardware.cpu_details.logical);
    expect(usage.sensors).toEqual(cpuReadings(nodes[7]).sensors);
    const overview = render(CpuCoresPanel, {
      ...node,
      Hardware: { ...node.Hardware, cpu_per_core_percent: undefined },
    });
    expect(overview).toContain("Proxmox host");
    expect(overview).toContain("lab-Host");
    expect(overview).toContain("47.0 °C");
  }
  const missing = cpuReadings({
    ...nodes[1],
    Temperatures: { cpu: 55 },
    Hardware: { cpu_details: { temperature_scope: "pve_host" } },
  });
  expect(missing.temperature).toBeUndefined();
  expect(missing.sensors).toEqual([]);
});
