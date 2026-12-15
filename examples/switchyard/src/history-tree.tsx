import type { Commit } from './history';

const ROW = 44;
const STEP = 16;
const point = (lane: number) => 10 + lane * STEP;

/** One coordinate system spans the entire scrolling list. An edge only
 * connects a commit to an actual parent that survived the current filter. */
export function logTree(commits: Commit[], tracks: Map<string, number>) {
  const nodes = commits.map((c, i) => ({
    id: c.id,
    parents: c.parents,
    lane: tracks.get(c.id) ?? 0,
    y: i * ROW + ROW / 2,
  }));
  const lookup = new Map(nodes.map(n => [n.id, n]));
  const edges = nodes.flatMap(({ id, lane, parents, y }) =>
    parents.flatMap((parent, number) => {
      const end = lookup.get(parent);
      if (!end) return [];
      const x = point(lane),
        to = point(end.lane);
      // A second parent forks near the merge. A topic rejoins its first
      // parent near the fork point, leaving the intervening rows connected.
      const bend = number === 0 ? end.y - 28 : y;
      const d =
        lane === end.lane
          ? `M${x} ${y}V${end.y}`
          : `M${x} ${y}V${bend}c0 15 ${to - x} 13 ${to - x} 28V${end.y}`;
      return [{ id, parent, lane: number === 0 ? lane : end.lane, d }];
    })
  );
  return {
    nodes,
    edges,
    width: point(Math.max(0, ...nodes.map(n => n.lane))) + 10,
  };
}

export function HistoryTree({
  tree,
  active,
}: {
  tree: ReturnType<typeof logTree>;
  active?: string;
}) {
  const height = tree.nodes.length * ROW;
  if (!height) return null;
  return (
    <svg
      aria-hidden='true'
      className='log-tree'
      width={tree.width}
      height={height}
      viewBox={`0 0 ${tree.width} ${height}`}
      preserveAspectRatio='none'
      fill='none'
    >
      {tree.edges.map(e => (
        <path
          key={`${e.id}-${e.parent}`}
          data-lane={e.lane % 6}
          d={e.d}
          stroke='var(--track)'
          strokeWidth='2'
          opacity={active === e.id ? 1 : 0.76}
        />
      ))}
      {tree.nodes.map(n => {
        const merge = n.parents.length > 1;
        return (
          <g
            key={n.id}
            transform={`translate(${point(n.lane)} ${n.y})`}
            data-lane={n.lane % 6}
            fill='var(--track)'
          >
            {active === n.id && <circle r='9' opacity='.2' />}
            <circle
              r={merge ? 5.5 : 4.25}
              stroke='var(--track)'
              strokeWidth='2'
              fill={active === n.id && !merge ? 'var(--track)' : 'var(--paper)'}
            />
            {merge && <circle r='2.3' />}
          </g>
        );
      })}
    </svg>
  );
}
