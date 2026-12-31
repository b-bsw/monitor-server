# Beszel hardware readings

Monitor reads the [api-beszel v1.3.0 OpenAPI contract](https://api-beszel.b-bsw.com/openapi.json) from `/v1/snapshot`, `/v1/live` and snapshot events on `/v1/stream`. Expand CPU, Memory or Disk on Live to inspect the current machine. The existing aggregate fields and the earlier optional hardware extensions still work with older feeds.

| Upstream fields | Live panel |
| --- | --- |
| `cpu.usage_percent`, `cpu.per_core_percent`, `cpu.breakdown_percent` | Overall use, logical CPU usage in array order starting at CPU 0, and CPU time breakdown |
| `cpu.model`, `model_scope`, `arch`, `sockets`, `physical_cores`, `logical_cpus` | Model and topology for the reported scope |
| `cpu.load_average.m1`, `m5`, `m15` | Load averages over 1, 5 and 15 minutes |
| `cpu.temperature_c`, `cpu.temperatures_c` | CPU temperature and named CPU sensors in °C. Machine-wide sensors remain in the Temperature card. |
| `ram.total_bytes`, `used_bytes`, `remaining_bytes`, `used_percent` | RAM use. Remaining means total minus used and differs from Linux MemAvailable. |
| `ram.buffer_cache_bytes`, `zfs_arc_bytes` | Buffer/cache and ZFS ARC as reported, without adding them to used memory |
| `ram.speeds_mts`, `speed_mts`, `speed_type`, `speed_scope` | Use the speed list when present and fall back to the single speed. A VM or LXC with scope `pve_host` shows the physical Proxmox host’s configured or rated speed. |
| `swap` | Total, used, free, percentage and source. Zero capacity means no swap and the percentage can be null. |
| `disk` | Primary capacity and usage in GiB, read/write rates in bytes per second, root device, filesystem and inode counts |
| `disk.filesystems[]` | Mountpoint, device, major/minor, filesystem, byte counts and inode usage per reported mount. Free includes reserved space. Available excludes it. |

The primary disk and the root filesystem can use different accounting rules and sample times. Monitor keeps the reported percentages separate and never sums mounts or host and guest capacities.

## Freshness and storage

The hardware data in `nodes[].Hardware` follows the selected online machine and its live or snapshot sample. Null is unavailable. Zero remains a reading. A null entry in the per-core array preserves that CPU’s position.

The API refreshes inventory separately, typically every 120 seconds. Monitor uses `inventory.sampled_at` and `inventory.stale_after_seconds` with a 300-second maximum. Expired inventory hides the CPU model and physical topology, RAM speed, devices, mounts, inodes and inventory-sourced swap. Live CPU, RAM, disk traffic and Beszel-sourced swap continue to follow the regular sample lifetime.

History keeps the existing aggregate metrics. CPU usage falls back to `cpu_percent` when the nested value is unavailable. No migration or extra per-machine requests are required. Local mode continues to use its native collectors.
