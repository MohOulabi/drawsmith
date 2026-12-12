import type { DiagramDoc } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import { builtinIconSet } from '@drawsmith/icons/all';
import type { Look } from './look';

// [!mark dress:28] [!note Cards with no hard outline: a faint edge, a fill that fades from white downwards and a soft shadow under each.]
function dress(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(node => {
      if (node.shape === 'lifeline' || node.lifeline) return node;
      return {
        ...node,
        ...(node.shape === 'diamond' ? { shape: 'hexagon' } : {}),
        style: {
          ...node.style,
          fill: 'sky',
          gradient: 'violet',
          strokeWidth: 1,
          shadow: 'lift',
          iconPlace: 'before',
          align: 'left',
        },
      };
    }),
    edges: doc.edges.map(edge =>
      edge.variant === 'message' ? edge : { ...edge, routing: 'orthogonal' }
    ),
    groups: doc.groups?.map(group => ({
      ...group,
      style: { ...group.style, color: 'indigo' },
    })),
  };
}

export const soft: Look = {
  id: 'soft',
  name: 'Soft product',
  about:
    'Rounded cards that float on quiet shadows, gentle fills, a friendly sans and lines that turn in wide curves.',
  ground: 'page',
  icons: builtinIconSet,
  // [!mark theme:77]
  theme: createTheme({
    node: {
      fontSize: 14,
      fontWeight: 500,
      padding: 14,
      strokeWidth: 1,
      maxLabelWidth: 170,
      iconSize: 20,
      iconGap: 10,
      radii: { rect: 16, round: 22, lifeline: 14, soft: 10, fine: 4 },
    },
    edge: {
      fontSize: 12,
      fontWeight: 600,
      strokeWidth: 1.6,
      cornerRadius: 18,
      arrowScale: 0.8,
      labelPadX: 9,
      labelPadY: 4,
      labelRadius: 10,
      dash: '1 6',
    },
    frame: {
      fontSize: 12.5,
      fontWeight: 600,
      strokeWidth: 0,
      radius: 24,
      titleInset: 16,
      padding: 20,
    },
    sequence: { stemWidth: 1.5, stemDash: '1 6', barRadius: 6, labelRadius: 8 },
    shadows: { lift: { x: 0, y: 6, blur: 18 } },
    tint: { soft: 0.1, faint: 0.07 },
    canvasPadding: 32,
    light: {
      background: '#f7f7fb',
      surface: '#ffffff',
      ink: '#1f2233',
      muted: '#5d6178',
      edge: '#8a8fb0',
      selection: '#6d5efc',
      guide: '#6d5efc',
      labelBackground: '#ecebff',
      shadows: { lift: '#3b3f8a26' },
      palette: {
        sky: '#ffffff',
        violet: '#efeefe',
        slate: '#dcdcec',
        teal: '#9fd8cf',
        amber: '#f3c98b',
        rose: '#f2a7b5',
        indigo: '#b7b9f5',
        emerald: '#a7dcb5',
      },
    },
    dark: {
      background: '#14151f',
      surface: '#1d1f2c',
      ink: '#eceefb',
      muted: '#a9adc8',
      edge: '#7d82a8',
      selection: '#9d92ff',
      guide: '#9d92ff',
      labelBackground: '#2a2a44',
      shadows: { lift: '#000000aa' },
      palette: {
        sky: '#262838',
        violet: '#1d1f2c',
        slate: '#3a3d55',
        teal: '#4c9c90',
        amber: '#b88a46',
        rose: '#b46a7b',
        indigo: '#6f73c9',
        emerald: '#5f9c70',
      },
    },
  }),
  dress,
};
