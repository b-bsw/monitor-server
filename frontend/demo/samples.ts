import type { Machine } from "@/components/machines/model";
import type { PowerReading } from "@/components/dashboard/PowerPanel";
import type { MetricsResponse, ServicesResponse } from "@/types";

export const machines: Machine[] = [
  { ID: "local", Name: "Demo server", Kind: "backend", Status: "online", LocalIPs: ["192.0.2.10"] },
  {
    ID: "lab.node.pve",
    Name: "pve",
    Kind: "node",
    Cluster: "lab",
    Status: "online",
    LocalIPs: ["192.0.2.11"],
  },
  {
    ID: "lab.qemu.101",
    Name: "application",
    Kind: "qemu",
    Cluster: "lab",
    Parent: "pve",
    Status: "running",
    LocalIPs: ["192.0.2.20"],
  },
  {
    ID: "lab.lxc.104",
    Name: "monitor-server",
    Kind: "lxc",
    Cluster: "lab",
    Parent: "pve",
    Status: "running",
    LocalIPs: ["192.0.2.21"],
  },
  { ID: "linux.db", Name: "database", Kind: "linux", Status: "online", LocalIPs: ["192.0.2.30"] },
  {
    ID: "lab.qemu.105",
    Name: "archive",
    Kind: "qemu",
    Cluster: "lab",
    Parent: "pve",
    Status: "running",
  },
  {
    ID: "lab.lxc.106",
    Name: "staging",
    Kind: "lxc",
    Cluster: "lab",
    Parent: "pve",
    Status: "stopped",
  },
];

type Scenario = "Normal" | "High load" | "Service outage";

const GB = 2 ** 30;
const MB = 2 ** 20;
const sin = Math.sin;

function storage(size: number, percent: number) {
  const total = size * GB;
  const used = Math.round((total * percent) / 100);
  return { total, used, free: total - used, used_percent: percent };
}

// Elapsed seconds drive all readings for a machine.
export function sample(machine: Machine, scenario: Scenario, tick: number) {
  const host = machine.Kind === "node";
  const guest = machine.Kind === "lxc" || machine.Kind === "qemu";
  const cores = host ? 24 : machine.Kind === "lxc" ? 2 : guest ? 8 : 12;
  const model = guest ? "Virtual CPU" : host ? "AMD Ryzen 9 7900" : "AMD Ryzen 5 7600";
  const busy = scenario === "High load";
  const outage = scenario === "Service outage";
  const t = tick + cores;
  const per_core = Array.from({ length: cores }, (_, i) =>
    busy ? 94 + 5 * sin(t + i) : 32 + 11 * sin(t / 4) + 18 * sin(t + 5 * i),
  );
  const usage = per_core.reduce((a, b) => a + b, 0) / cores;
  const seconds = 2457120 + tick;
  const ram = storage(guest ? cores * 2 : host ? 64 : 32, (busy ? 88 : 59) + 3 * sin(t / 7));
  const metrics: MetricsResponse = {
    cpu: {
      cores,
      per_core,
      usage_percent: usage,
      details: {
        model,
        arch: "x86_64",
        sockets: 1,
        physical: guest ? cores : cores / 2,
      },
    },
    cpu_temp: { available: !guest, celsius: 38 + usage / 2 },
    load: {
      load1: (cores * usage) / 100,
      load5: cores * (busy ? 0.82 : 0.27),
      load15: cores * 0.24,
    },
    ram: guest ? ram : { ...ram, speed: { rated: false, rates_mts: [4800] } },
    swap: storage(2, busy ? 54 : 10),
    uptime: {
      seconds,
      days: Math.floor(seconds / 86400),
      hours: Math.floor(seconds / 3600) % 24,
      minutes: Math.floor(seconds / 60) % 60,
    },
    host: {
      hostname: machine.Name,
      local_ips: machine.LocalIPs ?? [],
      os: "Linux",
      platform: host ? "Proxmox VE" : "Debian",
      platform_version: host ? "9" : "13",
      kernel_version: host || machine.Kind === "lxc" ? "6.14.11-4-pve" : "6.12.0-amd64",
      cpu_model: model,
    },
    disks: [
      {
        path: "/",
        device: guest ? "/dev/vda1" : "/dev/nvme0n1p1",
        filesystem: "ext4",
        ...storage(guest ? 48 : 128, 42),
      },
      {
        path: "/mnt/data",
        device: guest ? "/dev/vdb" : "/dev/sda",
        filesystem: "ext4",
        ...storage(guest ? 100 : 2048, 68),
      },
    ],
    disk_health: guest
      ? undefined
      : {
          errors: {},
          devices: [
            {
              name: "nvme0n1",
              kind: "disk",
              media: "NVMe",
              size: 128 * GB,
              passed: true,
              temperature: 39,
              wear: 7,
              hours: 5270,
            },
            {
              name: "sda",
              kind: "disk",
              media: "SSD",
              size: 2048 * GB,
              passed: true,
              temperature: 33,
              hours: 6220,
            },
          ],
        },
    network: [
      {
        interface: guest ? "eth0" : "enp3s0",
        kind: guest ? "Virtual" : "Physical",
        addresses: machine.LocalIPs,
        state: "up",
        speed_mbps: guest ? 1000 : 2500,
        bytes_sent: 125 * GB + tick * MB,
        bytes_recv: 365 * GB + tick * 8 * MB,
        send_rate_bps: MB * (1.5 + sin(t / 3) + 0.3 * sin(t * 2)),
        recv_rate_bps: MB * (8 + 4 * sin(t / 5) + 2 * sin(t * 3)),
        rate_valid: true,
        sample_ms: seconds * 1000,
      },
    ],
    processes: [
      host ? "qemu-system-x86" : "node",
      "postgres",
      "dockerd",
      "nginx",
      "systemd",
      "sshd",
    ].map((name, i) => {
      const mem_percent = [18, 12, 6, 3, 1, 0.5][i];
      return {
        pid: 1247 + i * 89,
        name,
        mem_percent,
        mem_rss: (ram.total * mem_percent) / 100,
        cpu_percent: usage * [0.46, 0.23, 0.12, 0.09, 0.05, 0.02][i],
        status: "running",
      };
    }),
    errors: {},
  };
  const services: ServicesResponse = {
    errors: {},
    systemd: [],
    containers: ["nginx", "postgres", "files", "redis"].map((name, i) => {
      const running = !(outage && name === "files");
      return {
        id: ["ab92152ce701", "7fb62a14bc01", "1f274bc903f8", "a184f3dd02af"][i],
        name,
        image: ["nginx:alpine", "postgres:17", "files:2", "redis:7"][i],
        running,
        created: 1,
        status: running ? "Up 3 days" : "Exited (1)",
        ports: [
          {
            host_ip: "127.0.0.1",
            host_port: String([443, 5432, 8080, 6379][i]),
            proto: "tcp",
            internal: String([443, 5432, 80, 6379][i]),
          },
        ],
      };
    }),
    health: ["Gitea", "Gateway", "File server", "Tuya API"].map((name, i) => {
      const healthy = !(outage && name === "File server");
      return {
        id: i + 1,
        name,
        url: "https://example.test/" + i,
        healthy,
        status_code: healthy ? 200 : 503,
        latency_ms: healthy ? Math.round([31, 12, 47, 86][i] + 5 * sin(t + i)) : 1205,
      };
    }),
  };
  if (machine.Kind === "linux") {
    metrics.disks[1] = { ...metrics.disks[1], ...storage(2048, 94) };
    if (metrics.disk_health) metrics.disk_health.devices[1].passed = false;
    services.containers = [];
  }
  if (machine.Kind === "qemu") {
    metrics.disk_health = {
      devices: [{ name: "vda", kind: "disk", media: "Virtual", size: 48 * GB }],
    };
  }
  return { metrics, services };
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
