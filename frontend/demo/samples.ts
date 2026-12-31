import type { Machine, Hardware } from "../components/machines/model";
import type { PowerReading } from "../components/dashboard/PowerPanel";
const sin = Math.sin;
const GiB = 2 ** 30;

function hardware(
  i: number,
  time: number,
  cpu: number,
  disk: number,
): Hardware | undefined {
  // Keep the last guest on the aggregate-only API.
  if (i === 8) return undefined;
  if (i === 3)
    return {
      cpu_per_core_percent: [0, null, cpu * 1.5, cpu * 1.5],
      ram: { free_bytes: 0 },
    };
  const logical = [6, 16, 1, 4, 64, 4, 2, 128][i];
  const swap = i === 2 ? 0 : GiB;
  return {
    cpu_per_core_percent: Array.from(
      { length: logical },
      (_, k) =>
        cpu +
        Math.min(cpu, 100 - cpu) *
          0.9 *
          sin(time / 2) *
          (logical === 1 ? 0 : sin(((k + 0.5) * 2 * Math.PI) / logical)),
    ),
    cpu_details: {
      model: i === 7 ? "Demo Server CPU" : "Virtual CPU",
      arch: "x86_64",
      logical,
      ...(i === 7
        ? {
            physical: 64,
            sockets: 2,
            mhz: 2650,
            caches: ["L1d 32 KiB", "L2 1 MiB"],
          }
        : {}),
    },
    load_average: {
      load1: 0.41 + 0.1 * sin(time / 8),
      load5: 0.36,
      load15: 0.35,
    },
    ram: { free_bytes: GiB, speed: { rates_mts: [3200], rated: i === 1 } },
    swap: {
      total_bytes: swap,
      used_bytes: swap / 8,
      free_bytes: (swap * 7) / 8,
      used_percent: swap ? 12.5 : 0,
    },
    disk: { free_gib: 50 - disk / 2 },
    filesystems: [
      {
        path: "/",
        device: "/dev/vda1",
        filesystem: "ext4",
        total_bytes: 50 * GiB,
        used_bytes: (disk / 2) * GiB,
        free_bytes: (50 - disk / 2) * GiB,
        used_percent: disk,
        inodes_total: 3276800,
        inodes_free: 2500000,
      },
      {
        path: "/srv/data",
        device: "/dev/vdb1",
        filesystem: "xfs",
        total_bytes: 100 * GiB,
        used_bytes: 8 * GiB,
        free_bytes: 92 * GiB,
        used_percent: 8,
        inodes_total: 4194304,
        inodes_free: 4000000,
      },
    ],
  };
}

export function sample(now: number): Machine[] {
  const second = Math.floor(now / 1000);
  return [
    "monitor-CT104",
    "web-VM101",
    "proxy-CT102",
    "db-CT103",
    "runner-VM107",
    "games-CT105",
    "jobs-CT100",
    "lab-Host",
    "vpn-CT106",
  ].map((Name, i) => {
    const snapshot = i === 6;
    const updated = snapshot ? Math.floor(second / 60) * 60 : second;
    const count = [3, 11, 0, 0, 1, 2, 0, 0, 0][i];
    const pct = i === 1 ? 82 : 42;
    const cpu = (i === 1 ? 90 : 31) + 5 * sin(updated / 3 + i);
    return {
      Name,
      ID: "beszel.demo" + i,
      Kind: i === 7 ? "Host" : i === 1 || i === 4 ? "VM" : "LXC",
      Status: "up",
      State: i === 3 ? "partial" : "fresh",
      Hardware: hardware(i, updated, cpu, pct),
      Updated: updated,
      Source: snapshot ? "snapshot" : "live",
      UptimeSeconds: i === 8 ? null : updated - 1700000000 + i * 4156,
      Values: {
        CPU: cpu,
        RAM: 59 + 0.5 * sin(updated / 4 + i),
        "RAM used bytes":
          ((59 + 0.5 * sin(updated / 4 + i)) / 100) * 4 * 2 ** 30,
        "RAM total bytes": 4 * 2 ** 30,
        Disk: pct,
        "Disk used GiB": pct / 2,
        "Disk total GiB": 50,
        "RX B/s": 45000 + 7000 * sin(updated / 3 + i),
        "TX B/s": 16000 + 4000 * sin(updated / 2 + i),
      },
      Temperatures: i === 7 ? { cpu: 47, nvme: 38 } : null,
      Docker: count
        ? {
            state: "fresh",
            source: "live",
            sampled_at: new Date(updated * 1000).toISOString(),
            status_sampled_at: new Date(
              Math.floor(now / 60000) * 60000,
            ).toISOString(),
            containers: Array.from({ length: count }, (_, k) => ({
              name: k ? "service-" + k : "worker",
              status: "Up 34 minutes",
              health: i === 1 && !k ? "unhealthy" : "healthy",
              cpu_percent: 0.4,
              memory_mib: 43,
              network: { rx_bytes_per_second: null, tx_bytes_per_second: 0 },
            })),
          }
        : { state: "not_reported", containers: null },
    };
  });
}
function watts(second: number, base: number) {
  return base * (1 + 0.12 * sin(second / 4) + 0.08 * sin(second * 1.7));
}

export function dailyPower(base: number, time: number) {
  return {
    time,
    version: 1,
    samples: Array.from({ length: 1441 }, (_, minute) => ({
      time: time - (1440 - minute) * 60000,
      watts: base * (1 + 0.2 * sin(minute / 110) + 0.08 * sin(minute / 4)),
    })),
  };
}

export function power(base: number, tick: number): PowerReading {
  const samples = Array.from({ length: 61 }, (_, i) => {
    const second = tick + i - 60;
    return { time: second * 1000, watts: watts(second, base) };
  });
  const total = (hours: number) => ({
    kwh: (base * hours) / 1000,
    seconds: hours * 3600,
    coverage: 100,
  });
  return {
    assigned: true,
    name: "Rack",
    problem: "",
    version: 1,
    samples,
    time: samples[60].time,
    watts: samples[60].watts,
    usage: {
      today: total(14),
      month: total(470),
      cost: total(470).kwh * 4.2,
      projected: total(720).kwh * 4.2,
    },
  };
}
