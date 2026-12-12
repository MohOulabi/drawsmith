import type { Color, DiagramDoc } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import { builtinIconSet } from '@drawsmith/icons/all';
import type { Look } from './look';

// [!mark fills:6] [!note Each role in the document gets a flat primary fill. Boxes keep a black outline and black words in light and dark. Lines, frames and shadows take the ink.]
const FILLS: Record<string, Color> = {
  teal: 'sky',
  amber: 'amber',
  rose: 'rose',
  indigo: 'emerald',
};

function dress(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(node => {
      const role = node.style?.color ?? 'slate';
      if (node.shape === 'lifeline')
        return {
          ...node,
          style: {
            ...node.style,
            color: 'indigo',
            fill: FILLS[role] ?? 'violet',
            textColor: 'slate',
          },
        };
      return {
        ...node,
        shape: node.lifeline
          ? node.shape
          : node.shape === 'diamond'
            ? 'diamond'
            : 'rect',
        style: {
          ...node.style,
          color: 'slate',
          fill: FILLS[role] ?? 'violet',
          textColor: 'slate',
          iconColor: 'slate',
          ...(node.lifeline ? {} : { shadow: 'block' }),
        },
      };
    }),
    edges: doc.edges.map(edge => ({
      ...edge,
      style: { ...edge.style, color: 'indigo' },
      ...(edge.variant === 'message'
        ? {}
        : { routing: 'orthogonal', toHead: 'triangle' }),
    })),
    groups: doc.groups?.map(group => ({
      ...group,
      style: { ...group.style, color: 'indigo' },
    })),
  };
}

export const brutalist: Look = {
  id: 'brutalist',
  name: 'Brutalist',
  about:
    'Thick black outlines, hard shadows with no blur, flat primary fills and heavy words.',
  ground: 'page',
  icons: builtinIconSet,
  // [!mark theme:80]
  theme: createTheme({
    node: {
      fontSize: 15,
      fontWeight: 700,
      padding: 12,
      strokeWidth: 3,
      maxLabelWidth: 150,
      radii: { rect: 0, round: 0, lifeline: 0, soft: 0, fine: 0 },
    },
    edge: {
      fontSize: 12.5,
      fontWeight: 700,
      strokeWidth: 3,
      cornerRadius: 0,
      arrowScale: 1.15,
      labelPadX: 6,
      labelPadY: 3,
      labelRadius: 0,
      dash: '9 6',
    },
    frame: {
      fontSize: 14,
      fontWeight: 700,
      strokeWidth: 3,
      radius: 0,
      titleInset: 12,
      padding: 18,
    },
    sequence: {
      tab: { fontSize: 13, fontWeight: 700 },
      guard: { fontSize: 13, fontWeight: 700 },
      stemWidth: 3,
      stemDash: '',
      actorStrokeWidth: 3,
      barRadius: 0,
    },
    shadows: { block: { x: 6, y: 6, blur: 0 } },
    tint: { soft: 0, faint: 0 },
    canvasPadding: 28,
    light: {
      background: '#f1ede4',
      surface: '#f1ede4',
      ink: '#111111',
      muted: '#333333',
      edge: '#111111',
      selection: '#ff3d2e',
      guide: '#ff3d2e',
      shadows: { block: '#111111ff' },
      palette: {
        indigo: '#111111',
        slate: '#111111',
        sky: '#5b8cff',
        amber: '#ffd23f',
        rose: '#ff6b5b',
        emerald: '#3ddc97',
        violet: '#ffffff',
        teal: '#5b8cff',
      },
    },
    dark: {
      background: '#121212',
      surface: '#121212',
      ink: '#f5f1e8',
      muted: '#d6d0c4',
      edge: '#f5f1e8',
      selection: '#ff6b5b',
      guide: '#ff6b5b',
      shadows: { block: '#f5f1e8ff' },
      palette: {
        indigo: '#f5f1e8',
        slate: '#111111',
        sky: '#5b8cff',
        amber: '#ffd23f',
        rose: '#ff6b5b',
        emerald: '#3ddc97',
        violet: '#ffffff',
        teal: '#5b8cff',
      },
    },
  }),
  dress,
};
