import type { DiagramDoc } from '@drawsmith/core';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import type { SceneElement, SceneTransform } from '@drawsmith/core/svg';
import { createTheme, type ThemeColors } from '@drawsmith/core/theme';
import type { Look } from './look';

// [!mark colours:19] [!note One green for lines and boxes, one amber for what asks a question. The ground is the look's own in light and dark.]
const SCREEN: ThemeColors = {
  background: '#0b0f0b',
  surface: '#0b0f0b',
  ink: '#d9f2d4',
  muted: '#8fb98a',
  edge: '#5ee36a',
  selection: '#ffb000',
  guide: '#ffb000',
  palette: {
    slate: '#5ee36a',
    teal: '#5ee36a',
    emerald: '#5ee36a',
    sky: '#5ee36a',
    indigo: '#5ee36a',
    violet: '#5ee36a',
    amber: '#ffb000',
    rose: '#ffb000',
  },
};

// [!mark corners:33] [!note A small plus at each corner of a box, as box drawing characters join on a terminal. Drawn as lines, so there is nothing to measure.]
const ARM = 3.5;
const plusCorners: SceneTransform = (scene, { geometry }) => ({
  ...scene,
  items: scene.items.map(item => {
    if (item.kind !== 'node' || item.part !== 'node') return item;
    const box = geometry.nodes.find(n => n.id === item.id);
    if (!box || box.w < 24) return item;
    const marks: SceneElement[] = [];
    for (const x of [box.x, box.x + box.w])
      for (const y of [box.y, box.y + box.h])
        marks.push(
          {
            type: 'line',
            x1: x - ARM,
            y1: y,
            x2: x + ARM,
            y2: y,
            stroke: 'var(--drawsmith-ink)',
            strokeWidth: 1.2,
          },
          {
            type: 'line',
            x1: x,
            y1: y - ARM,
            x2: x,
            y2: y + ARM,
            stroke: 'var(--drawsmith-ink)',
            strokeWidth: 1.2,
          }
        );
    return { ...item, elements: [...item.elements, ...marks] };
  }),
});

// [!mark dress:26] [!note Words in lower case and joined by underscores, as names in code are. The document holds them that way, so they are measured that way.]
function dress(doc: DiagramDoc): DiagramDoc {
  const name = (text?: string) => text?.toLowerCase().replaceAll(' ', '_');
  return {
    ...doc,
    nodes: doc.nodes.map(node => {
      const { icon: _icon, ...rest } = node;
      if (node.shape === 'lifeline' || node.lifeline)
        return { ...rest, label: name(node.label) ?? '' };
      return {
        ...rest,
        label: name(node.label) ?? '',
        shape: node.shape === 'diamond' ? 'hexagon' : 'rect',
        style: { ...node.style, dash: true, radius: 0 },
      };
    }),
    edges: doc.edges.map(edge => ({
      ...edge,
      ...(edge.label ? { label: name(edge.label) } : {}),
      ...(edge.variant === 'message' ? {} : { routing: 'orthogonal' }),
    })),
    groups: doc.groups?.map(group => ({
      ...group,
      label: `[ ${name(group.label)} ]`,
    })),
  };
}

export const terminal: Look = {
  id: 'terminal',
  name: 'Terminal',
  about:
    'A near black screen, one green and one amber, monospace names, dashed boxes and no fills.',
  ground: 'own',
  fontSet: MONO_FONT_SET,
  // [!mark theme:42]
  theme: createTheme({
    font: 'mono',
    fonts: { mono: "'Cascadia Mono', ui-monospace, monospace" },
    node: {
      fontSize: 12,
      fontWeight: 400,
      padding: 10,
      strokeWidth: 1,
      maxLabelWidth: 170,
      radii: { rect: 0, round: 0, lifeline: 0, soft: 0, fine: 0 },
    },
    edge: {
      fontSize: 11,
      fontWeight: 400,
      strokeWidth: 1,
      cornerRadius: 0,
      arrowScale: 0.7,
      dash: '2 3',
      labelRadius: 0,
      labelPadX: 4,
    },
    frame: {
      fontSize: 11,
      fontWeight: 400,
      strokeWidth: 1,
      radius: 0,
      dash: '1 3',
      titleInset: 10,
      padding: 16,
    },
    sequence: {
      tab: { fontSize: 11, fontWeight: 400 },
      guard: { fontSize: 11, fontWeight: 400 },
      stemWidth: 1,
      stemDash: '1 3',
      barRadius: 0,
    },
    tint: { soft: 0, faint: 0 },
    canvasPadding: 24,
    light: SCREEN,
    dark: SCREEN,
  }),
  transformScene: plusCorners,
  dress,
};
