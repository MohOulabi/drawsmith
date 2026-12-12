import type { DiagramDoc } from '@drawsmith/core';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import type { SceneElement, SceneTransform } from '@drawsmith/core/svg';
import { createTheme, type ThemeColors } from '@drawsmith/core/theme';
import { builtinIconSet } from '@drawsmith/icons/all';
import type { Look } from './look';

// [!mark colours:19] [!note The same colours in light and dark: a blueprint brings its own ground.]
const SHEET: ThemeColors = {
  background: '#123e73',
  surface: '#123e73',
  ink: '#f2f7ff',
  muted: '#b9cff0',
  edge: '#e4eeff',
  selection: '#ffd166',
  guide: '#ffd166',
  palette: {
    slate: '#e4eeff',
    teal: '#ffffff',
    amber: '#ffd166',
    rose: '#ffb4a8',
    indigo: '#cfe0ff',
    emerald: '#b8f0d0',
    sky: '#cfe0ff',
    violet: '#dccfff',
  },
};

// [!mark ticks:36] [!note Short lines past every corner of a box, as a draughtsman marks one. They are drawn over the scene and change no size.]
const REACH = 7;
const cornerTicks: SceneTransform = (scene, { geometry }) => ({
  ...scene,
  items: scene.items.map(item => {
    if (item.kind !== 'node' || item.part !== 'node') return item;
    const box = geometry.nodes.find(n => n.id === item.id);
    if (!box || box.w < 24) return item;
    const ticks: SceneElement[] = [];
    for (const x of [box.x, box.x + box.w])
      for (const y of [box.y, box.y + box.h]) {
        const out = x === box.x ? -REACH : REACH;
        const down = y === box.y ? -REACH : REACH;
        ticks.push(
          {
            type: 'line',
            x1: x,
            y1: y,
            x2: x + out,
            y2: y,
            stroke: 'var(--drawsmith-muted)',
            strokeWidth: 0.6,
          },
          {
            type: 'line',
            x1: x,
            y1: y,
            x2: x,
            y2: y + down,
            stroke: 'var(--drawsmith-muted)',
            strokeWidth: 0.6,
          }
        );
      }
    return { ...item, elements: [...item.elements, ...ticks] };
  }),
});

// [!mark caps:19] [!note Labels are written in capitals in the document, so they are measured in capitals.]
function dress(doc: DiagramDoc): DiagramDoc {
  const caps = (text = '') => text.toUpperCase();
  return {
    ...doc,
    nodes: doc.nodes.map(node => ({
      ...node,
      label: caps(node.label),
      style: { ...node.style, radius: 0 },
    })),
    edges: doc.edges.map(edge => ({
      ...edge,
      ...(edge.label ? { label: caps(edge.label) } : {}),
      ...(edge.variant === 'message'
        ? {}
        : { routing: 'orthogonal', toHead: 'open' }),
    })),
    groups: doc.groups?.map(group => ({ ...group, label: caps(group.label) })),
  };
}

export const blueprint: Look = {
  id: 'blueprint',
  name: 'Blueprint',
  about:
    'A drawing sheet in deep blue, thin white lines, square corners and capitals in a monospace face.',
  ground: 'own',
  fontSet: MONO_FONT_SET,
  icons: builtinIconSet,
  // [!mark theme:40]
  theme: createTheme({
    font: 'mono',
    fonts: { mono: "'Cascadia Mono', ui-monospace, monospace" },
    node: {
      fontSize: 11,
      fontWeight: 400,
      padding: 11,
      strokeWidth: 1,
      maxLabelWidth: 150,
      radii: { rect: 0, round: 0, lifeline: 0, soft: 0, fine: 0 },
    },
    edge: {
      fontSize: 10,
      fontWeight: 400,
      strokeWidth: 0.9,
      cornerRadius: 0,
      dash: '6 3',
      arrowScale: 0.75,
      labelRadius: 0,
    },
    frame: {
      fontSize: 10,
      fontWeight: 600,
      strokeWidth: 0.8,
      radius: 0,
      dash: '2 3',
      titleInset: 10,
    },
    sequence: {
      tab: { fontSize: 10, fontWeight: 600 },
      guard: { fontSize: 10, fontWeight: 400 },
      stemWidth: 0.8,
      stemDash: '1 4',
      barRadius: 0,
    },
    tint: { soft: 0, faint: 0.06 },
    canvasPadding: 28,
    light: SHEET,
    dark: SHEET,
  }),
  transformScene: cornerTicks,
  dress,
};
