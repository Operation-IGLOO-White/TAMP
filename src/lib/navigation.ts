import type { LatLng } from "./polyline";

export function metres(a: LatLng, b: LatLng) {
  const y = (b[0] - a[0]) * 111_195;
  const x = (b[1] - a[1]) * 111_195 * Math.cos((a[0] + b[0]) * Math.PI / 360);
  return Math.hypot(x, y);
}
export function heading(a: LatLng, b: LatLng) {
  const radians = Math.PI / 180;
  const delta = (b[1] - a[1]) * radians;
  return (Math.atan2(Math.sin(delta) * Math.cos(b[0] * radians),
    Math.cos(a[0] * radians) * Math.sin(b[0] * radians) - Math.sin(a[0] * radians) * Math.cos(b[0] * radians) * Math.cos(delta)) / radians + 360) % 360;
}
export const angleDelta = (from: number, to: number) => (((to - from) % 360 + 540) % 360) - 180;

/** Closest point on a road segment, not the first 4% of the entire route. */
export function projectOnRoute(point: LatLng, line: LatLng[]) {
  let best = { point, distance: Infinity, index: 0, along: 0, total: 0, bearing: 0 };
  let total = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!; const b = line[i + 1]!;
    const scale = Math.cos(point[0] * Math.PI / 180);
    const dx = (b[1] - a[1]) * scale; const dy = b[0] - a[0];
    const length = metres(a, b);
    const t = Math.max(0, Math.min(1, ((point[1] - a[1]) * scale * dx + (point[0] - a[0]) * dy) / (dx * dx + dy * dy || 1)));
    const projected: LatLng = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const distance = metres(point, projected);
    if (distance < best.distance) best = { point: projected, distance, index: i, along: total + length * t, total: 0, bearing: heading(a, b) };
    total += length;
  }
  return { ...best, total };
}
export const hasStartedNavigation = (status: string) =>
  ["EN_ROUTE_PICKUP", "AT_PICKUP", "LOADED", "IN_TRANSIT", "AT_DROPOFF"].includes(status);
