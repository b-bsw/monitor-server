import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AlertList, MachineGrid } from "./MachineGrid";
import { alertsByMachine } from "./inventory";

const machine = {
  ID: "beszel.demo1",
  Name: "server-VM100",
  Kind: "VM",
  Status: "up",
  State: "partial",
  Updated: 0,
  Values: { CPU: 0, Disk: 76, "TX B/s": 0 },
  Temperatures: { cpu: 45, nvme: 38, unknown: null },
  Docker: { state: "fresh", containers: [] },
};

function render(node, alerts = []) {
  return renderToStaticMarkup(
    createElement(MachineGrid, {
      machines: [node],
      alerts: alertsByMachine(alerts),
    }),
  );
}

test("partial cards distinguish real zeros from missing data and link to Live", () => {
  const card = render(machine);
  expect(card).toContain('href="/dashboard?node=beszel.demo1"');
  expect(card).toContain("server-VM100, VM, partial");
  expect(card.match(/role="progressbar"/g)).toHaveLength(2);
  expect(card).toContain("0.00%");
  expect(card).toContain("0 B/s");
  expect(card).toContain("0 containers");
  expect(card).toContain("45 °C");
  expect(card).not.toContain("NaN");
});

test("down machines show no zero usage bars or phantom containers", () => {
  const card = render({
    ...machine,
    Status: "down",
    Values: {},
    Temperatures: null,
    Docker: { state: "not_reported", containers: null },
  });
  expect(card).toContain("server-VM100, VM, down");
  expect(card).not.toContain('role="progressbar"');
  expect(card).not.toContain("0 containers");
  expect(card).toContain("Not reported");
  expect(card).not.toContain("°C");
});

test("a card shows active alerts for its exact machine ID only", () => {
  const card = render(machine, [
    { Key: "beszel.demo1/CPU" },
    { Key: "beszel.demo1/docker/worker" },
    { Key: "beszel.demo10/down" },
  ]);
  expect(card).toContain("Alerts for server-VM100 (2)");
});

test("a guest card identifies the CPU source and keeps other sensors separate", () => {
  const card = render({
    ...machine,
    Temperatures: { nvme: 90 },
    Hardware: {
      cpu_details: {
        temperature_c: 54,
        temperature_scope: "pve_host",
        temperature_host_id: "lab",
        temperature_host_name: "lab-Host",
      },
    },
  });
  expect(card).toContain("54.0 °C");
  expect(card).toContain("Normal");
  expect(card).toContain("Proxmox host");
  expect(card).toContain("lab-Host");
  expect(card).toContain("90 °C");
  expect(card).not.toContain("Hot</span>");
});

test("the alert list formats temperature, legacy percent and status rules", () => {
  const html = renderToStaticMarkup(
    createElement(AlertList, {
      alerts: [
        {
          Key: "h/cpu_temperature",
          Label: "CPU temperature",
          Value: 91,
          Threshold: 85,
          Unit: "°C",
        },
        { Key: "h/CPU", Label: "CPU", Value: 95, Threshold: 90 },
        { Key: "h/down", Label: "Down", Flag: true },
      ],
    }),
  );
  expect(html).toContain("91.0°C / 85.0°C");
  expect(html).toContain("95.0% / 90.0%");
  expect(html).toContain("Down</p>");
});
