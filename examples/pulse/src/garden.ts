import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import type { SceneElement, SceneTransform } from '@drawsmith/core/svg';
import {
  box,
  CREAM,
  circle,
  gradient,
  group,
  INK,
  path,
  text,
} from './drawing';

export const LAUNCH = `mindmap
  root((Launch))
    Design
      Prototype
      Icons
    Code
      Components
      Tests
    Release
      Changelog
      Packages
    Docs
      API
      Examples`;

const COLORS = [
  ['#ffb4b9', '#ff5f56'],
  ['#fcf279', '#fb9c26'],
  ['#decfff', '#9875fe'],
  ['#b9f7bf', '#68caaa'],
];

interface Position {
  x: number;
  y: number;
  depth: number;
  branch: number;
}

function leaf(
  x: number,
  y: number,
  rotation: number,
  scale: number,
  fill: string,
  tint: string
) {
  const veins = Array.from({ length: 12 }, (_, i) =>
    path(
      `M0 0Q${37 + i * 6.4} ${-81 + 11 * i} 169 -33`,
      'none',
      '#163d33',
      1.35,
      0.32
    )
  );
  return group(
    `translate(${x} ${y}) rotate(${rotation}) scale(${scale})`,
    path('M0 0Q35 -83 169 -33Q113 59 0 0Z', fill),
    veins,
    path('M0 0Q91 -20 169 -33', 'none', tint, 1.7)
  );
}

function branchLine(
  start: Position,
  end: Position,
  paint: string,
  tint: string
) {
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  const parts: SceneElement[] = [];
  if (end.depth === 1) {
    for (let i = 0; i < 7; i++) {
      parts.push(
        path(
          `M0 0C173 ${-74 + 6 * i} 169 ${163 + 5 * i} ${width} ${height}`,
          'none',
          i ? tint : paint,
          24 - i * 3,
          i ? 0.14 : 1
        )
      );
    }
    parts.push(
      leaf(146, 29, -46, 0.56, paint, tint),
      leaf(183, 81, 95, 0.92, paint, tint),
      leaf(220, 128, 55, 0.83, paint, tint),
      circle(141, 23, 7, tint)
    );
  } else {
    parts.push(
      path(`M0 0C170 0 125 ${height} ${width} ${height}`, 'none', tint, 9),
      leaf(112, height * 0.29, 102, 0.44, paint, tint),
      leaf(143, height * 0.5, 64, 0.57, paint, tint),
      circle(156, height * 0.69, 9, paint)
    );
  }
  const sx = Math.sign(end.x - start.x);
  const sy = Math.sign(end.y - start.y);
  return group(`translate(${start.x} ${start.y}) scale(${sx} ${sy})`, parts);
}

function flower(label: string) {
  const petals = Array.from({ length: 36 }, (_, i) => {
    const h = 136 + 11 * Math.sin((i * Math.PI) / 3);
    return group(
      `rotate(${i * 10})`,
      path(
        `M0 0C-63 -38 -34 -${h} 0 -${h + 5}C42 -${h} 56 -45 0 0Z`,
        'url(#petal) #ffd687',
        '#f99f4c',
        1.25
      )
    );
  });
  return group(
    'translate(0 0)',
    gradient('petal', -22, -140, 10, -65, '#fff1ad', '#ff5126'),
    petals,
    circle(0, 0, 95, '#ffe8a6', INK, 3),
    circle(0, 0, 85, 'none', '#ae6933', 2),
    text(0, 14, label, Math.min(39, 225 / label.length))
  );
}

function bud(label: string, position: Position, light: string, dark: string) {
  const { x, y, depth, branch } = position;
  const move = `translate(${x} ${y})`;
  if (!depth) return group(move, flower(label));
  const id = `tone-${branch}`;
  if (depth === 1)
    return group(
      move,
      gradient(id, -115, -40, 116, 50, light, dark),
      box(-131, -56, 262, 112, 56, `url(#${id}) ${dark}`),
      box(-123, -48, 246, 96, 48, 'none', CREAM, 1.8, 0.55),
      text(0, 16, label, Math.min(46, 336 / label.length))
    );
  const width = Math.min(265, label.length * 18 + 85);
  const side = x < 900 ? -1 : 1;
  return group(
    move,
    box(-width / 2, -41, width, 82, 41, '#102d26', light, 3.7),
    text(0, 12, label, Math.min(34, 340 / label.length), light, 600),
    group(
      `translate(${side * (width / 2 + 28)} 0)`,
      path('M0 -15 Q1 -2 15 0Q1 1 0 15Q-2 1 -15 0Q-2 -2 0 -15Z', light)
    )
  );
}

export function garden(palette = 0) {
  const parsed = fromMermaid(LAUNCH);
  if (parsed.status !== 'ok') throw new Error('Expected a mind map');
  const source = parsed.doc;
  const children = (id: string) =>
    source.edges.filter(edge => edge.from === id).map(edge => edge.to);
  const root = source.nodes[0].id;
  const positions = new Map<string, Position>();
  positions.set(root, { x: 900, y: 365, depth: 0, branch: 0 });
  children(root).forEach((id, branch) => {
    const sx = branch < 2 ? -1 : 1;
    const sy = branch % 2 ? -1 : 1;
    positions.set(id, {
      x: 900 + sx * 373,
      y: 365 + sy * 157,
      depth: 1,
      branch,
    });
    children(id).forEach((child, index) => {
      positions.set(child, {
        x: 900 + sx * 715,
        y: 365 + sy * (65 + 183 * index),
        depth: 2,
        branch,
      });
    });
  });
  function position(id: string) {
    const point = positions.get(id);
    if (!point) throw new Error(`No position for ${id}`);
    return point;
  }
  const doc: DiagramDoc = {
    ...source,
    nodes: source.nodes.map(node => {
      const { x, y, depth } = position(node.id);
      const w = [192, 262, 250][depth],
        h = [192, 112, 85][depth];
      return { ...node, x: x - w / 2, y: y - h / 2, w, h };
    }),
  };
  const transformScene: SceneTransform = (scene, context) => ({
    ...scene,
    viewBox: { x: 0, y: 0, w: 1800, h: 730 },
    items: scene.items.map(item => {
      if (item.part === 'background')
        return { ...item, elements: [box(0, 0, 1800, 730, 0, '#0b2924')] };
      const edge = context.doc.edges.find(e => e.id === item.id);
      const node = context.doc.nodes.find(n => n.id === (edge?.to ?? item.id));
      if (!node) return item;
      const end = position(node.id);
      const [light, dark] = COLORS[(end.branch + palette) % COLORS.length];
      const artwork = edge
        ? branchLine(position(edge.from), end, dark, light)
        : bud(node.label ?? '', end, light, dark);
      return { ...item, elements: [artwork] };
    }),
  });
  return { doc, transformScene };
}
