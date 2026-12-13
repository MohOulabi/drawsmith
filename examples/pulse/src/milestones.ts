import { type DiagramDoc, defineKind } from '@drawsmith/core';
import type { SceneTransform } from '@drawsmith/core/svg';
import { circle, group, INK, path, text } from './drawing';

export const STAGES = ['Brief', 'Design', 'Review', 'Launch'];
const COLORS = ['#baadff', '#ffaff0', '#ffb257', '#c3fa44'];
const ICONS = [
  'M-22 -29H11L23 -16V28H-22Z M-11 -6H10M-11 6H5M-11 17H9',
  'M-25 24L-20 7L12 -26L27 -12L-6 21Z M6 -20L20 -6',
  'M-22 0L-5 17L26 -19',
  'M-18 29V-29Q-8 -34 3 -27T27 -26V4Q17 11 2 4T-18 5',
];

export const MILESTONES = defineKind({
  name: 'custom:milestones',
  label: 'Milestones',
  shapes: [
    {
      name: 'custom:milestone',
      size: { w: 216, h: 160 },
      outline: (w, h) => circle(w / 2, h / 2, 69, 'none').d,
      standIn: 'circle',
    },
  ],
});

export const TIMELINE: DiagramDoc = {
  version: 1,
  kind: 'custom:milestones',
  nodes: STAGES.map((label, index) => ({
    id: `m${index}`,
    label,
    x: 45 + index * 372,
    y: 71,
    w: 216,
    h: 160,
    shape: 'custom:milestone',
    meta: { week: index + 1 },
  })),
  edges: STAGES.slice(1).map((_, index) => ({
    id: `line${index}`,
    from: `m${index}`,
    to: `m${index + 1}`,
    toHead: 'none',
    routing: 'straight',
  })),
};

export function timelineLook(selected: number): SceneTransform {
  return (scene, { doc }) => ({
    ...scene,
    viewBox: { x: 0, y: 0, w: 1422, h: 336 },
    items: scene.items.map(item => {
      const edge = doc.edges.find(e => e.id === item.id);
      const index = doc.nodes.findIndex(n => n.id === (edge?.from ?? item.id));
      if (index < 0) return item;
      const node = doc.nodes[index];
      const x = (node.x ?? 0) + 108;
      if (edge)
        return {
          ...item,
          elements: [path(`M${x + 69} 151h234`, 'none', INK, 5)],
        };
      return {
        ...item,
        elements: [
          group(
            `translate(${x} 151)`,
            ...(selected === index ? [circle(0, 0, 82, 'none', INK, 3)] : []),
            circle(0, 5, 69, INK),
            circle(0, 0, 69, COLORS[index], INK, 4),
            path(ICONS[index], 'none', INK, 6),
            text(
              0,
              -101,
              `WEEK 0${node.meta?.week}`,
              22,
              INK,
              600,
              'middle',
              true
            ),
            text(0, 144, node.label ?? '', 43)
          ),
        ],
      };
    }),
  });
}
