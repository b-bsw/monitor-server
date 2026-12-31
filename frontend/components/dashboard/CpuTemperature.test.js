import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CpuTemperatureDetails,
  TemperatureSensors,
  TemperatureValue,
} from "./CpuTemperature";

const render = (component, props) =>
  renderToStaticMarkup(createElement(component, props));

test("CPU temperatures keep the existing limits with a label for each color", () => {
  for (const [value, label, tone] of [
    [0, "Normal", "emerald"],
    [70, "Normal", "emerald"],
    [70.1, "Warm", "amber"],
    [85, "Warm", "amber"],
    [85.1, "Hot", "red"],
  ]) {
    const reading = render(TemperatureValue, { value });
    expect(reading).toContain(label);
    expect(reading).toContain("text-" + tone + "-400");
    expect(reading).toContain(value.toFixed(1) + " °C");
  }
});

test("the hottest core excludes package sensors and missing readings, with stable numeric ordering", () => {
  const html = render(CpuTemperatureDetails, {
    temperature: 91,
    sensors: [
      { name: "coretemp_package_id_0", celsius: 91 },
      { name: "coretemp_core_10", celsius: 77 },
      { name: "core_2", celsius: 47 },
      { name: "Core 1", celsius: null },
    ],
  });
  expect(html).toContain("Hottest core · Core 10");
  expect(html).toContain('title="coretemp_package_id_0"');
  expect(html).toContain("Package 0");
  expect(html.indexOf('title="core_2"')).toBeLessThan(
    html.indexOf('title="coretemp_core_10"'),
  );
  expect(html).toContain("—");
  expect(html).not.toContain(">0.0 °C");
});

test("aggregate-only CPU readings are shown once and unrelated sensors stay neutral", () => {
  const aggregate = render(CpuTemperatureDetails, {
    temperature: 54,
    sensors: [{ name: "Reported temperature", celsius: 54 }],
  });
  expect(aggregate.match(/54\.0 °C/g)).toHaveLength(1);
  expect(aggregate).not.toContain("Hottest core");
  expect(render(CpuTemperatureDetails, { sensors: [] })).toContain(
    "No CPU temperature sensors",
  );
  const hardware = render(TemperatureSensors, {
    sensors: [
      { name: "nvme_composite", celsius: 91 },
      { name: "coretemp_core_0", celsius: 75 },
    ],
  });
  expect(hardware).toContain("text-amber-400");
  expect(hardware).not.toContain("text-red-400");
});

test("a VM shows the physical host and sensor time separately from its vCPUs", () => {
  const host = {
    id: "pve1",
    name: "lab-Host",
    sampledAt: "2027-01-01T00:00:00Z",
  };
  const detail = render(CpuTemperatureDetails, {
    host,
    temperature: 54,
    sensors: [{ name: "core_5", celsius: 53 }],
  });
  expect(detail).toContain("Physical cores on Proxmox host");
  expect(detail).toContain('href="/dashboard?node=beszel.pve1"');
  expect(detail).toContain("lab-Host");
  expect(detail).toContain(host.sampledAt);
  expect(detail).toContain("Hottest core · Core 5");
  expect(render(CpuTemperatureDetails, { host, sensors: [] })).toContain(
    "No current CPU temperature",
  );
});
