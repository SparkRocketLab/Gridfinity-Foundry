/** Drop consecutive points closer than 1e-6 mm, including a repeated closing point. */
export function uniqueRing<T extends { x: number; y: number }>(points: T[]): T[] {
  const ring: T[] = [];
  for (const p of points) {
    const last = ring[ring.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1e-6) {
      continue;
    }
    ring.push(p);
  }
  if (ring.length > 1) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) {
      ring.pop();
    }
  }
  return ring;
}
