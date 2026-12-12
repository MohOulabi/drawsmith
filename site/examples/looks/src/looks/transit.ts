import type { Color, DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/theme';
import type { Look } from './look';

const DOT = 16;

/** A circle of `w` across and `h` down, centred in the box. */
function ring(w: number, h: number, wide: number): string {
  const r = DOT / 2;
  const x = (w - wide) / 2 + r;
  const y = h / 2;
  const run = wide - DOT;
  return `M${x} ${y - r}H${x + run}A${r} ${r} 0 0 1 ${x + run} ${y + r}H${x}A${r} ${r} 0 0 1 ${x} ${y - r}Z`;
}

// [!mark station:15] [!note The station is the outline, so lines end on its ring. Its name stands above it, with as much room left empty below, so the ring sits on the line through the middle of the box.]
function station(name: string, wide: number): ShapeDefinition {
  return {
    name,
    size: { w: 64, h: 64 },
    minSize: { w: wide + 8, h: 48 },
    outline: (w, h) => ring(w, h, wide),
    label: (w, h) => ({ x: 0, y: 0, w, h: (h - DOT) / 2 - 3 }),
    ports: [
      { name: 'west', x: 0, y: 0.5, dir: 'left' },
      { name: 'east', x: 1, y: 0.5, dir: 'right' },
    ],
    icon: false,
    standIn: 'circle',
  };
}

const STATION = station('custom:station', DOT);
const INTERCHANGE = station('custom:interchange', DOT * 2.25);

/** The colour each element plays in the document, or none. */
const role = (color?: Color) =>
  color && color !== 'slate' && color !== 'amber' ? color : undefined;

// [!mark dress:51] [!note Every line takes the colour of the line it belongs to: its own, else that of the stop it runs to, else the main line. A message takes its sender's.]
function dress(doc: DiagramDoc): DiagramDoc {
  const byId = new Map(doc.nodes.map(node => [node.id, node]));
  const sequence = doc.kind === 'sequence';
  return {
    ...doc,
    direction: sequence ? doc.direction : 'LR',
    nodes: doc.nodes.map(node => {
      if (node.shape === 'lifeline') return node;
      if (node.lifeline)
        return {
          ...node,
          style: { ...node.style, fill: 'violet', color: 'slate' },
        };
      const { icon: _icon, ...rest } = node;
      return {
        ...rest,
        shape:
          node.shape === 'diamond' ? 'custom:interchange' : 'custom:station',
        style: {
          color: 'slate',
          fill: 'violet',
          strokeWidth: 3.5,
          padding: { t: 0, r: 2, b: 2, l: 2 },
          valign: 'bottom',
        },
      };
    }),
    edges: doc.edges.map(edge => {
      const from = byId.get(edge.from)?.style?.color;
      const to = byId.get(edge.to)?.style?.color;
      const color = edge.style?.color ?? (sequence ? from : role(to)) ?? 'teal';
      return {
        ...edge,
        style: { ...edge.style, color },
        ...(sequence
          ? {}
          : {
              routing: 'orthogonal',
              fromHead: 'none',
              toHead: 'none',
              fromPort: 'east',
              toPort: 'west',
            }),
      };
    }),
    groups: doc.groups?.map(group => ({
      ...group,
      style: { ...group.style, color: 'sky', dash: true },
    })),
  };
}

export const transit: Look = {
  id: 'transit',
  name: 'Transit map',
  about:
    'Thick coloured lines through round stations, names beside the line, and wide even bends.',
  ground: 'page',
  shapes: [STATION, INTERCHANGE],
  // [!mark theme:71]
  theme: createTheme({
    node: {
      fontSize: 12.5,
      fontWeight: 600,
      lineHeight: 1.15,
      padding: 2,
      maxLabelWidth: 110,
      strokeWidth: 3.5,
      radii: { lifeline: 18 },
    },
    edge: {
      fontSize: 11,
      fontWeight: 600,
      strokeWidth: 6,
      cornerRadius: 22,
      arrowScale: 0.7,
      labelRadius: 9,
      labelPadX: 7,
      dash: '6 5',
    },
    frame: {
      fontSize: 11.5,
      fontWeight: 700,
      strokeWidth: 1.2,
      radius: 18,
      titleInset: 14,
      dash: '2 5',
      padding: 16,
    },
    sequence: { stemWidth: 5, stemDash: '', barRadius: 6, actorStrokeWidth: 2 },
    tint: { soft: 0.14, faint: 0.05 },
    canvasPadding: 28,
    light: {
      background: '#fbfaf7',
      surface: '#ffffff',
      ink: '#1c1c1c',
      muted: '#4d4d4d',
      edge: '#1c1c1c',
      selection: '#0098d4',
      guide: '#0098d4',
      palette: {
        slate: '#1c1c1c',
        violet: '#ffffff',
        teal: '#00843d',
        rose: '#dc241f',
        indigo: '#7a3b9b',
        amber: '#f2a900',
        sky: '#0072bc',
        emerald: '#00a77e',
      },
    },
    dark: {
      background: '#15181c',
      surface: '#1d2126',
      ink: '#f1f1f1',
      muted: '#c4c4c4',
      edge: '#f1f1f1',
      selection: '#46b9ec',
      guide: '#46b9ec',
      palette: {
        slate: '#f1f1f1',
        violet: '#15181c',
        teal: '#2fbf71',
        rose: '#ff5a4f',
        indigo: '#b884db',
        amber: '#ffc233',
        sky: '#4aa3e8',
        emerald: '#37c9a0',
      },
    },
  }),
  dress,
};
