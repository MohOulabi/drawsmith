import type { EdgePath, LayoutEngine } from '@drawsmith/core';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';

/** What `forceLayout` takes. */
export interface ForceOptions {
  /** How long a line wants to be. */
  distance?: number;
  /** How hard nodes push each other away. Negative pushes. */
  charge?: number;
}

interface Body extends SimulationNodeDatum {
  id: string;
  w: number;
  h: number;
}

/**
 * A force layout by d3-force: lines pull their ends together, nodes push
 * each other apart, and the picture settles where the two balance.
 *
 * It starts from the drawing before, so a node that was drawn stays near
 * where it was and the new ones find room round it.
 */
export function forceLayout(options: ForceOptions = {}): LayoutEngine {
  const distance = options.distance ?? 170;
  const charge = options.charge ?? -500;
  return {
    // [!mark name]
    name: 'custom:force',
    async run(doc, { sizes, previous }) {
      const was = new Map(previous?.nodes.map(b => [b.id, b]));
      // [!mark start:15]
      // The simulation works with the middle of each node. A node that
      // was drawn starts where it was. Any other starts in a cell of a
      // square grid round the origin, which is plain arithmetic, so every
      // browser and server starts the same and ends with the same picture.
      const columns = Math.ceil(Math.sqrt(sizes.nodes.length));
      const bodies: Body[] = sizes.nodes.map((s, i) => {
        const b = was.get(s.id);
        return b
          ? { ...s, x: b.x + b.w / 2, y: b.y + b.h / 2 }
          : {
              ...s,
              x: ((i % columns) - (columns - 1) / 2) * distance,
              y: (Math.floor(i / columns) - (columns - 1) / 2) * distance,
            };
      });
      const body = new Map(bodies.map(b => [b.id, b]));
      const moved = new Set<string>();
      const links: SimulationLinkDatum<Body>[] = [];
      for (const edge of doc.edges) {
        const a = body.get(edge.from);
        const b = body.get(edge.to);
        if (!a || !b || a === b) continue;
        links.push({ source: a, target: b });
        // [!mark beside:13]
        // A new node in a drawing that grows starts just beyond a drawn
        // node it is linked to, away from the middle, so it pushes little
        // on its way to its place.
        for (const [fresh, drawn] of [
          [a, b],
          [b, a],
        ] as const) {
          if (was.has(fresh.id) || !was.has(drawn.id)) continue;
          if (moved.has(fresh.id)) continue;
          moved.add(fresh.id);
          fresh.x = (drawn.x ?? 0) * 1.4 + 1;
          fresh.y = (drawn.y ?? 0) * 1.4 + 1;
        }
      }

      const simulation = forceSimulation(bodies)
        .force(
          'link',
          forceLink<Body, SimulationLinkDatum<Body>>(links).distance(distance)
        )
        .force('charge', forceManyBody().strength(charge))
        // A circle round each box, so no two boxes overlap.
        .force(
          'collide',
          forceCollide<Body>(b => Math.sqrt(b.w * b.w + b.h * b.h) / 2 + 12)
        )
        .force('x', forceX(0).strength(0.04))
        .force('y', forceY(0).strength(0.04))
        // d3 works this rate out with a power, whose last digit can also
        // differ between engines. Given as a number it is the same
        // everywhere. This is d3's own rate: about 300 steps to rest.
        .alphaDecay(0.0228)
        .stop();
      // A drawing that only grew is warm already. Less heat moves the
      // nodes drawn before less.
      if (was.size > 0) simulation.alpha(0.1);
      // Run it to rest here. Nothing is drawn until it has settled.
      // [!mark call]
      while (simulation.alpha() > simulation.alphaMin()) simulation.tick();

      // [!mark straight:9]
      // Each line runs straight from one box to the other, along the line
      // between their middles.
      const edges: EdgePath[] = [];
      for (const edge of doc.edges) {
        const a = body.get(edge.from);
        const b = body.get(edge.to);
        if (!a || !b || a === b || edge.hidden) continue;
        edges.push({ id: edge.id, points: [leave(a, b), leave(b, a)] });
      }

      return {
        doc: {
          ...doc,
          nodes: doc.nodes.map(node => {
            const b = body.get(node.id);
            return b
              ? { ...node, x: mid(b).x - b.w / 2, y: mid(b).y - b.h / 2 }
              : node;
          }),
        },
        edges,
      };
    },
  };
}

/** The middle of a body, once the simulation has given it one. */
function mid(b: Body): { x: number; y: number } {
  return { x: b.x ?? 0, y: b.y ?? 0 };
}

/** Where the line from the middle of `a` to the middle of `b` leaves the
 *  box of `a`. */
function leave(a: Body, b: Body): { x: number; y: number } {
  const from = mid(a);
  const to = mid(b);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const t = Math.min(
    dx === 0 ? 1 : a.w / 2 / Math.abs(dx),
    dy === 0 ? 1 : a.h / 2 / Math.abs(dy),
    1
  );
  return { x: from.x + dx * t, y: from.y + dy * t };
}
