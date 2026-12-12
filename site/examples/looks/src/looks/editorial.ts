import type { DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import { SERIF_FONTS } from '../fonts/serif';
import type { Look } from './look';

// [!mark shape:8] [!note A hairline box under a heavy rule, as a newspaper heads a column.]
const HEADLINE: ShapeDefinition = {
  name: 'custom:headline',
  size: { w: 150, h: 52 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  parts: w => [{ type: 'path', d: `M0 0H${w}V4H0Z`, paint: 'solid' }],
  label: (w, h) => ({ x: 0, y: 4, w, h: h - 4 }),
  standIn: 'rect',
};

// [!mark dress:25] [!note Every box becomes a headline with its words set to the left. Lifelines and their bars keep their own shapes.]
function dress(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(node => {
      if (node.shape === 'lifeline' || node.lifeline)
        return { ...node, style: { ...node.style, color: 'slate' } };
      const { icon: _icon, ...rest } = node;
      return {
        ...rest,
        shape: 'custom:headline',
        style: {
          ...node.style,
          color: node.shape === 'diamond' ? 'amber' : 'slate',
          align: 'left',
          padding: { t: 10, r: 14, b: 12, l: 12 },
        },
      };
    }),
    edges: doc.edges.map(edge =>
      edge.variant === 'message'
        ? edge
        : { ...edge, routing: 'orthogonal', toHead: 'open' }
    ),
  };
}

export const editorial: Look = {
  id: 'editorial',
  name: 'Editorial print',
  about:
    'Warm paper, black hairlines, serif words with room around them and one red for each decision.',
  ground: 'page',
  fontSet: SERIF_FONTS,
  shapes: [HEADLINE],
  // [!mark theme:82]
  theme: createTheme({
    font: 'serif',
    fonts: { serif: "'Source Serif 4', Georgia, serif" },
    node: {
      fontSize: 15,
      fontWeight: 500,
      lineHeight: 1.25,
      padding: 10,
      maxLabelWidth: 150,
      strokeWidth: 0.75,
      radii: { rect: 0, round: 0, lifeline: 0, soft: 0, fine: 0 },
    },
    edge: {
      fontSize: 12.5,
      fontWeight: 500,
      strokeWidth: 0.75,
      cornerRadius: 0,
      arrowScale: 0.6,
      dash: '3 3',
    },
    frame: {
      fontSize: 12.5,
      fontWeight: 600,
      strokeWidth: 0.75,
      radius: 0,
      titleInset: 10,
      padding: 22,
    },
    sequence: {
      tab: { fontSize: 12, fontWeight: 600 },
      guard: { fontSize: 12, fontWeight: 500 },
      stemWidth: 0.75,
      stemDash: '1 3',
      actorStrokeWidth: 0.75,
    },
    compartment: {
      title: { fontWeight: 600 },
      row: { fontWeight: 500 },
      stereotype: { fontWeight: 500 },
      keyWeight: 600,
    },
    tint: { soft: 0, faint: 0 },
    canvasPadding: 32,
    light: {
      background: '#f5efe3',
      surface: '#f5efe3',
      ink: '#1b1814',
      muted: '#5b5249',
      edge: '#1b1814',
      selection: '#c4122f',
      guide: '#c4122f',
      palette: {
        slate: '#1b1814',
        teal: '#1b1814',
        amber: '#c4122f',
        rose: '#6f6458',
        indigo: '#1b1814',
        emerald: '#1b1814',
        sky: '#1b1814',
        violet: '#1b1814',
      },
    },
    dark: {
      background: '#1a1714',
      surface: '#1a1714',
      ink: '#f1e9dc',
      muted: '#c2b6a6',
      edge: '#f1e9dc',
      selection: '#ff6a5c',
      guide: '#ff6a5c',
      palette: {
        slate: '#f1e9dc',
        teal: '#f1e9dc',
        amber: '#ff6a5c',
        rose: '#b3a695',
        indigo: '#f1e9dc',
        emerald: '#f1e9dc',
        sky: '#f1e9dc',
        violet: '#f1e9dc',
      },
    },
  }),
  dress,
};
