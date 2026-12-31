# Optional Beszel hardware readings

This is a proposed extension to the [api-beszel v1.2.0 schema](https://api-beszel.b-bsw.com/docs#/). Monitor accepts the existing aggregate fields unchanged. To populate the expandable Live panels, the upstream service can add these fields to each system in `/v1/snapshot`, `/v1/live` and each `/v1/stream` sample. Keep the usual identity, status, timestamps and other readings.

Example system excerpt

```json
{
  "cpu_percent": 15,
  "cpu_per_core_percent": [0, 30, null, 15],
  "cpu_details": {
    "model": "Example CPU",
    "arch": "x86_64",
    "mhz": 2200,
    "sockets": 1,
    "physical": 2,
    "logical": 4,
    "caches": ["L1d 32 KiB", "L2 256 KiB"]
  },
  "load_average": { "load1": 0.34, "load5": 0.31, "load15": 0.28 },
  "temperatures_c": { "coretemp_package_id_0": 42 },
  "ram": {
    "total_bytes": 4294967296,
    "used_bytes": 1073741824,
    "used_percent": 25,
    "free_bytes": 2147483648,
    "speed": { "rates_mts": [3200], "rated": false }
  },
  "swap": { "total_bytes": 0, "used_bytes": 0, "free_bytes": 0, "used_percent": 0 },
  "disk": { "total_gib": 20, "used_gib": 5, "free_gib": 14, "used_percent": 26.32 },
  "filesystems": [
    {
      "path": "/",
      "device": "/dev/vda1",
      "filesystem": "ext4",
      "total_bytes": 21474836480,
      "used_bytes": 5368709120,
      "free_bytes": 15032385536,
      "used_percent": 26.32,
      "inodes_total": 1310720,
      "inodes_free": 1032044
    }
  ]
}
```

- Each new field is optional. Omit or send null for unavailable measurements. Zero is a valid reading. Send integer byte counts, inode counts and MT/s rates. Percentages range from 0 to 100.
- Index the CPU array by logical CPU number starting at zero. Leave a null slot for a missing reading. Send real utilization measured over the sample interval. Load averages cover 1, 5 and 15 minutes. Keep sensor readings in the existing named temperature map.
- Set `rated` to true when only the rated speed is available. Report actual free memory and disk space independently of used values to account for caches and reserved blocks.
- Keep the primary disk in GiB (2^30 bytes). Include a separate entry for every visible mount with a nonempty path. Mounts can share storage, so Monitor shows them individually.
- Use the same sample time and machine ID as the aggregate metrics. Monitor exposes the new fields in `nodes[].Hardware` for a current, online machine. A live sample replaces its snapshot as a unit. Include details on the live feed for continuous display. Down and expired samples have no hardware readings.
- History keeps the existing aggregate metrics. Per-core utilization, inventory and mount details are live only. Local mode uses its native collectors and requires no changes to Beszel.
