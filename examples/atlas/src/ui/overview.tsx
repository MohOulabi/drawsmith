import type { Geometry, Rect } from '@drawsmith/core';
import type { Snapshot } from '../data/health';

const W = 200;
const H = 124;

/**
 * The whole map in a corner, drawn from the boxes the library laid out,
 * each card a cell in its state's colour, with the part on screen
 * outlined. A press on it takes the map to the nearest card. It repeats
 * what the map shows, so it is hidden from screen readers.
 */
export function Overview({
  geometry,
  bounds,
  visible,
  snapshot,
  onPick,
}: {
  geometry: Geometry;
  /** The area the map's scene spans. */
  bounds: Rect;
  /** The part on screen, in the same units. */
  visible: Rect | null;
  snapshot: Snapshot;
  onPick: (id: string) => void;
}) {
  const k = Math.min(W / bounds.w, H / bounds.h);
  const ox = (W - bounds.w * k) / 2 - bounds.x * k;
  const oy = (H - bounds.h * k) / 2 - bounds.y * k;
  const at = (r: Rect) => ({
    x: ox + r.x * k,
    y: oy + r.y * k,
    width: Math.max(1, r.w * k),
    height: Math.max(1, r.h * k),
  });
  const view = visible ? clip(at(visible)) : null;

  const onClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * W;
    const y = ((event.clientY - box.top) / box.height) * H;
    let best: string | null = null;
    let near = Number.POSITIVE_INFINITY;
    for (const node of geometry.nodes) {
      const r = at(node);
      const d = Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y);
      if (d < near) {
        near = d;
        best = node.id;
      }
    }
    if (best) onPick(best);
  };

  return (
    <div className='overview' aria-hidden='true'>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: repeats the map, which has its own keys */}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} onClick={onClick}>
        <title>Overview</title>
        {geometry.groups.map(g => (
          <rect key={g.id} className='ov-frame' {...at(g)} rx='2' />
        ))}
        {geometry.nodes.map(n => (
          <rect
            key={n.id}
            className='ov-node'
            data-status={snapshot.readings.get(n.id)?.status ?? 'ok'}
            {...at(n)}
          />
        ))}
        {view && <rect className='ov-view' {...view} />}
      </svg>
    </div>
  );
}

function clip(r: { x: number; y: number; width: number; height: number }) {
  const x = Math.max(0.5, r.x);
  const y = Math.max(0.5, r.y);
  const right = Math.min(W - 0.5, r.x + r.width);
  const bottom = Math.min(H - 0.5, r.y + r.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}
