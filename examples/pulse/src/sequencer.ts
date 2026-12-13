import { type DiagramDoc, type DiagramNode, defineKind } from '@drawsmith/core';
import type { SceneElement, SceneTransform } from '@drawsmith/core/svg';
import { box, circle, gradient, group, INK, path, text } from './drawing';

export const LANES = ['Kick', 'Snare', 'Hats', 'Bass', 'Keys'];
export const STEPS = 16;
const COLORS = ['#ff633f', '#98a9ff', '#5be4b6', '#ffbf49', '#d09aff'];
const SHADOWS = ['#b53b23', '#5559a7', '#267e71', '#c18c32', '#894cb4'];
const PATTERN = [
  '1000100010001000',
  '0000100000001000',
  '0010001000100011',
  '1001001000100100',
  '0010010010100010',
];
const ACID = '#c3fa44';

export const SEQUENCER = defineKind({
  name: 'custom:sequencer',
  label: 'Sequencer',
  shapes: [
    {
      name: 'custom:pad',
      size: { w: 76, h: 82 },
      outline: (w, h) => box(0, 0, w, h, 12, 'none').d,
      standIn: 'rect',
    },
  ],
  rules: {
    grid: {
      check(doc) {
        const pads = doc.nodes.filter(node => node.shape === 'custom:pad');
        const cells = new Set(
          pads.map(node => `${node.meta?.lane}-${node.meta?.step}`)
        );
        const valid = LANES.every((_, lane) =>
          Array.from({ length: STEPS }, (_, step) =>
            cells.has(`${lane}-${step}`)
          ).every(Boolean)
        );
        return valid && pads.length === LANES.length * STEPS
          ? []
          : [
              {
                code: 'custom:step-count',
                path: 'nodes',
                message: 'Use five lanes of sixteen steps.',
              },
            ];
      },
    },
  },
});

function column(step: number) {
  return 292 + step * 83 + Math.floor(step / 4) * 12;
}

export function sequence(): DiagramDoc {
  return {
    version: 1,
    kind: 'custom:sequencer',
    nodes: [
      { id: 'desk', label: 'Beat machine', x: 0, y: 0, w: 1690, h: 172 },
      ...PATTERN.flatMap((row, lane) =>
        [...row].map((bit, step) => ({
          id: `pad-${lane}-${step}`,
          shape: 'custom:pad' as const,
          x: column(step) - 38,
          y: 238 + lane * 99,
          w: 76,
          h: 82,
          meta: { step, lane, lit: bit === '1' },
        }))
      ),
    ],
    edges: [],
  };
}

export function notesAt(doc: DiagramDoc, step: number) {
  return doc.nodes
    .filter(n => n.meta?.lit && n.meta.step === step)
    .map(n => Number(n.meta?.lane));
}

function panel(bpm: number) {
  const panel: SceneElement[] = [
    gradient('base', 10, 70, 1500, 650, '#fff9ed', '#d5cfc1'),
    box(0, 18, 1690, 771, 55, '#83796d'),
    box(0, 0, 1690, 768, 55, 'url(#base) #f5f3e0', '#fff6dc', 3),
  ];
  for (const x of [49, 1641])
    for (const y of [48, 722])
      panel.push(
        circle(x, y, 9, '#aba794', '#b6b096', 2),
        path(`M${x - 5} ${y - 5}l10 10`, 'none', '#44423e', 3)
      );
  panel.push(
    box(91, 74, 70, 70, 9, INK),
    ...Array.from({ length: 5 }, (_, j) =>
      box(100 + 11 * j, 109 - ((j % 3) + 1) * 7, 6, ((j % 3) + 1) * 14, 3, ACID)
    ),
    text(193, 128, 'custom:sequencer', 51, INK, 700, 'start', true),
    box(791, 47, 625, 126, 18, '#5f594f'),
    box(793, 53, 621, 119, 17, '#19221e'),
    text(1270, 133, String(bpm), 55, ACID, 600, 'middle', true),
    text(1362, 132, 'BPM', 23, '#bccf9c', 600, 'middle', true)
  );
  for (let q = 0; q < 44; q++) {
    const h =
      8 + Math.abs(32 * Math.cos((q + 1) * 0.115) * Math.cos(q * 0.47 + 0.42));
    panel.push(box(823 + 8 * q, 112 - h, 5, h * 2, 2.5, ACID));
  }
  panel.push(
    gradient('dial', 1470, 45, 1590, 170, '#747479', '#121219'),
    circle(1533, 115, 66, '#918877'),
    circle(1533, 106, 66, 'url(#dial) #333333'),
    circle(1533, 104, 55, '#282728', INK, 2),
    path('M1539 87L1558 61', 'none', '#fff6ce', 7)
  );
  for (let n = 0; n < 5; n++)
    panel.push(
      text(86, 291 + n * 99, LANES[n], 30, INK, 700, 'start'),
      circle(215, 281 + n * 99, 8, COLORS[n], INK, 1.5)
    );
  for (let n = 0; n < 16; n++) {
    panel.push(circle(column(n), 206, 6, '#9b978e'));
    if (n % 4 === 0) panel.push(box(column(n) - 20, 727, 40, 6, 3, '#9e998f'));
  }
  return panel;
}

function pad(node: DiagramNode) {
  const { x = 0, y = 0, w = 76, h = 82 } = node;
  const lane = Number(node.meta?.lane);
  const lit = node.meta?.lit;
  return group(
    `translate(${x} ${y})`,
    box(-1, -2, w + 2, h + 6, 15, '#3e3734', '#bdb4a7', 2),
    box(2, 5, w - 4, h - 4, 12, lit ? SHADOWS[lane] : '#aaa299'),
    box(2, 1, w - 4, 70, 12, lit ? COLORS[lane] : '#fffaf0', '#ffffff', 1.5),
    lit ? [circle(w / 2, 36, 6, INK)] : []
  );
}

export function machine(bpm: number): SceneTransform {
  return (scene, { doc }) => {
    const nodes = new Map(doc.nodes.map(node => [node.id, node]));
    return {
      ...scene,
      viewBox: { x: 0, y: 0, w: 1690, h: 790 },
      items: scene.items.map(item => {
        const node = nodes.get(item.id ?? '');
        if (!node) return item;
        return {
          ...item,
          elements: item.id === 'desk' ? panel(bpm) : [pad(node)],
        };
      }),
    };
  };
}
