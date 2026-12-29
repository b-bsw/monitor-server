import type { Container, Machine } from "../machines/model";
export const problem = (c: Container) =>
  c.health === "unhealthy" ||
  !/^(up|running)\b/i.test(c.status) ||
  /\(paused\)/i.test(c.status);
export function diskIssue(n: Machine) {
  return n.Values.Disk > 75;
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
