import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  defineKind,
} from '@drawsmith/core';
import type { SceneElement, SceneTransform } from '@drawsmith/core/svg';
import { box, CREAM, circle, group, INK, path, text } from './drawing';

type Stop = [x: number, y: number, name: string];
export const LINES = ['Coral', 'Blue', 'Green', 'Gold', 'Violet'];
const ROUTES: [`#${string}`, Stop[]][] = [
  [
    '#ff5435',
    [
      [25, 486, 'West'],
      [255, 486, 'Opera'],
      [523, 218, 'Central'],
      [910, 218, 'Market'],
      [1184, 492, 'Gallery'],
      [1520, 492, 'Bay'],
      [1775, 492, 'East'],
    ],
  ],
  [
    '#3b70f6',
    [
      [319, -40, ''],
      [319, 106, 'Hill'],
      [523, 218, 'Central'],
      [523, 504, 'Plaza'],
      [776, 757, 'Pier'],
      [1075, 757, 'Quay'],
    ],
  ],
  [
    '#0c9f6e',
    [
      [910, -50, ''],
      [910, 218, 'Market'],
      [718, 410, 'Studio'],
      [718, 652, 'Lake'],
      [944, 878, ''],
    ],
  ],
  [
    '#e9a123',
    [
      [153, 814, ''],
      [153, 666, 'Park'],
      [523, 504, 'Plaza'],
      [941, 504, 'Depot'],
      [1260, 185, 'Gardens'],
      [1624, 185, 'Library'],
      [1820, -11, ''],
    ],
  ],
  [
    '#9c5cde',
    [
      [1293, 885, ''],
      [1293, 719, 'Port'],
      [1520, 492, 'Bay'],
      [1520, 289, 'Theatre'],
      [1263, 32, ''],
    ],
  ],
];

function streets(): SceneElement[] {
  const bg: SceneElement[] = [box(0, 0, 1800, 840, 0, '#efe9d7')];
  for (let j = -15; j < 40; j++) {
    bg.push(
      path(`M${j * 78} -100l401 1120`, 'none', '#fffdf0', j % 5 ? 5 : 14),
      path(`M-200 ${j * 69}l2300 -805`, 'none', '#fffdf0', j % 5 ? 5 : 14)
    );
  }
  for (const [x, y, w, h] of [
    [644, 28, 186, 111],
    [50, 160, 208, 189],
    [1072, 555, 168, 178],
    [1339, 325, 121, 78],
    [1625, 641, 205, 120],
  ])
    bg.push(
      group(
        `translate(${x} ${y}) rotate(-18)`,
        box(0, 0, w, h, 25, '#c0e2ac'),
        Array.from({ length: 16 }, (_, j) =>
          circle(
            w / 2 + Math.sin(j * 23) * w * 0.39,
            h / 2 + Math.cos(j * 17) * h * 0.35,
            8,
            '#91c38c'
          )
        )
      )
    );
  bg.push(
    path(
      'M-42 748C315 812 474 645 751 605S1205 780 1435 345S1665 2 1902 105',
      'none',
      '#9ad6ed',
      68
    )
  );
  return bg;
}
const OFFSETS: Record<string, number[]> = {
  Central: [0, -42],
  Market: [87, 58],
  Plaza: [-73, 53],
  Studio: [-72, -20],
  Bay: [-54, -41],
  Lake: [-51, 51],
  Theatre: [89, 9],
  Gallery: [6, 58],
  Pier: [-56, 56],
  West: [43, -36],
  East: [-32, -36],
  Hill: [-47, -26],
  Depot: [-12, 53],
  Gardens: [0, -36],
  Port: [70, 12],
};
export const METRO = defineKind({
  name: 'custom:metro',
  label: 'Metro',
  shapes: [
    {
      name: 'custom:station',
      size: { w: 64, h: 64 },
      outline: (w, h) => circle(w / 2, h / 2, 14, 'none').d,
      standIn: 'circle',
    },
  ],
});

export function network(): DiagramDoc {
  const stations = new Map<string, DiagramNode>();
  const edges: DiagramEdge[] = [];
  for (const [line, [color, stops]] of ROUTES.entries()) {
    let from: string | undefined;
    for (const [index, [x, y, name]] of stops.entries()) {
      const id = name || `end-${line}-${index}`;
      const existing = stations.get(id);
      if (existing) existing.meta = { transfer: true };
      else
        stations.set(id, {
          id,
          label: name,
          x: x - 32,
          y: y - 32,
          w: 64,
          h: 64,
          shape: 'custom:station',
        });
      if (from)
        edges.push({
          id: `track-${line}-${index}`,
          from,
          to: id,
          meta: { line },
          toHead: 'none',
          routing: 'straight',
          style: { color, strokeWidth: 22 },
        });
      from = id;
    }
  }
  return {
    version: 1,
    kind: 'custom:metro',
    nodes: [...stations.values()],
    edges,
  };
}

export function mapLook(selected: number): SceneTransform {
  return (scene, { doc, geometry }) => {
    function point(id: string) {
      const node = geometry.nodes.find(n => n.id === id);
      if (!node) throw new Error(`Unknown station ${id}`);
      return [node.x + node.w / 2, node.y + node.h / 2];
    }
    const active = new Set(
      doc.edges
        .filter(e => e.meta?.line === selected)
        .flatMap(e => [e.from, e.to])
    );
    return {
      ...scene,
      viewBox: { x: 0, y: 0, w: 1800, h: 840 },
      items: scene.items.map(item => {
        if (item.kind === 'background') return { ...item, elements: streets() };
        const edge = doc.edges.find(e => e.id === item.id);
        if (edge) {
          const d = `M${point(edge.from).join(' ')}L${point(edge.to).join(' ')}`;
          const opacity =
            selected === -1 || selected === edge.meta?.line ? 1 : 0.11;
          return {
            ...item,
            opacity,
            elements: [path(d, 'none', edge.style?.color, 23)],
          };
        }
        const node = doc.nodes.find(n => n.id === item.id);
        if (!node?.label) return { ...item, elements: [] };
        const [x, y] = point(node.id);
        const [dx, dy] = OFFSETS[node.id] ?? [0, -39];
        const transfer = node.meta?.transfer;
        const opacity = selected === -1 || active.has(node.id) ? 1 : 0.34;
        return {
          ...item,
          opacity,
          elements: [
            circle(x, y, transfer ? 22 : 12, transfer ? INK : CREAM, INK, 4),
            ...(transfer ? [circle(x, y, 11, CREAM)] : []),
            text(x + dx, y + dy, node.label, 30),
          ],
        };
      }),
    };
  };
}
