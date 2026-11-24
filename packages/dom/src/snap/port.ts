import type { PortSnap, SnapOptions, SnapPoint, SnapPort } from './types';

/**
 * Snaps a dragged edge end to the nearest port within reach of `point`,
 * the reach being `distance` screen pixels at `zoom`. Ports at the same
 * distance are taken in id order. With `off`, or nothing in reach, the
 * point comes back as it was.
 */
export function snapPort(
  point: SnapPoint,
  ports: readonly SnapPort[],
  options: SnapOptions = {}
): PortSnap {
  const r = (options.distance ?? 6) / (options.zoom ?? 1);
  const near: { p: SnapPort; d: number }[] = [];
  if (!options.off)
    for (const p of ports) {
      const dx = p.x - point.x;
      const dy = p.y - point.y;
      const d = dx * dx + dy * dy;
      if (d <= r * r) near.push({ p, d });
    }
  near.sort(
    (a, b) =>
      a.d - b.d ||
      (a.p.id < b.p.id
        ? -1
        : a.p.id > b.p.id
          ? 1
          : a.p.x - b.p.x || a.p.y - b.p.y)
  );
  const first = near[0]?.p;
  return {
    x: first ? first.x : point.x,
    y: first ? first.y : point.y,
    port: first ? first.id : null,
    near: near.map(n => n.p.id),
  };
}
