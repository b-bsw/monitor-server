import type { Container, Machine, Overview } from "../machines/model";
export const problem = (c: Container) =>
  c.health === "unhealthy" ||
  (!!c.status && !/^(up|running)\b/i.test(c.status)) ||
  /\(paused\)/i.test(c.status);
export function diskIssue(n: Machine) {
  return n.Values.Disk > 75;
}
export function usageColor(value: number) {
  return value > 90
    ? "bg-red-400"
    : value > 75
      ? "bg-amber-400"
      : "bg-emerald-400";
}
export function hottestSensor(n: Machine) {
  const readings = Object.values(n.Temperatures ?? {}).filter(
    (t): t is number => t != null,
  );
  return readings.length ? Math.max(...readings) : null;
}
export function alertsByMachine(
  alerts: Overview["alerts"],
  nodes: Machine[] = [],
) {
  const result = new Map<string, Overview["alerts"]>();
  for (const alert of alerts) {
    const [id] = alert.Key.split("/", 1);
    const group = result.get(id);
    if (group) group.push(alert);
    else result.set(id, [alert]);
  }
  // Guest bells can show the same host incident without duplicating the fleet alert.
  for (const n of nodes) {
    const cpu = n.Hardware?.cpu_details;
    if (
      !live(n) ||
      cpu?.temperature_scope !== "pve_host" ||
      !cpu.temperature_host_id ||
      cpu.temperature_c == null
    )
      continue;
    const id = "beszel." + cpu.temperature_host_id;
    const incident = result
      .get(id)
      ?.find((a) => a.Key === id + "/cpu_temperature");
    if (incident) result.set(n.ID, [...(result.get(n.ID) ?? []), incident]);
  }
  return result;
}
export function live(n: Machine) {
  return n.Status === "up" && ["fresh", "partial"].includes(n.State);
}
export function coverage(nodes: Machine[]) {
  const reporting = nodes.filter((n) => n.Docker.containers != null);
  return {
    count: reporting.reduce(
      (sum, n) => sum + (n.Docker.containers?.length ?? 0),
      0,
    ),
    reporting: reporting.length,
  };
}
