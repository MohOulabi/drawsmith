import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  defineKind,
} from '@drawsmith/core';
import type {
  SceneElement,
  ScenePath,
  SceneText,
  SceneTransform,
} from '@drawsmith/core/svg';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { ancestors, type History } from './history';

const LIGHT = [
  '#6955df',
  '#108468',
  '#d25d2c',
  '#2879d8',
  '#aa7850',
  '#bc3f79',
];
const LIGHT_TEXT = [
  '#604ac7',
  '#00795d',
  '#b7481c',
  '#2469b1',
  '#915f29',
  '#ae3f75',
];
const DARK = ['#a995ff', '#43d7ad', '#ff9b63', '#76baff', '#ddb778', '#f183bc'];
const PAPER = '#fcfcfe';
const NIGHT = '#15161a';
export const THEME: Theme = createTheme({
  canvasPadding: 14,
  light: { background: PAPER, ink: '#22232a', selection: '#5446db' },
  dark: {
    background: NIGHT,
    ink: '#f3f6fa',
    edge: '#93a1b4',
    selection: '#f3f6fa',
  },
});

const WIDTH = 166;
const HEIGHT = 152;
function line(
  d: string,
  stroke: string,
  strokeWidth = 2,
  fill = 'none'
): ScenePath {
  return {
    type: 'path',
    d,
    stroke,
    strokeWidth,
    fill,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };
}
function dot(
  x: number,
  y: number,
  r: number,
  fill: string,
  stroke = 'none',
  width = 0
): ScenePath {
  const arc = `a${r} ${r} 0 1 0`;
  return line(
    `M${x - r} ${y}${arc} ${2 * r} 0${arc} ${-2 * r} 0Z`,
    stroke,
    width,
    fill
  );
}
function word(
  x: number,
  y: number,
  text: string,
  fontSize: number,
  fill: string,
  mono = false
): SceneText {
  return {
    type: 'text',
    x,
    y,
    text,
    fill,
    fontSize,
    fontWeight: mono ? 450 : 550,
    textAnchor: 'middle',
    fontFamily: mono
      ? 'Geist Mono Variable, Menlo, monospace'
      : 'Geist Variable, sans-serif',
  };
}

export const GIT = defineKind({
  name: 'custom:git',
  label: 'Git history',
  shapes: [
    {
      name: 'custom:commit',
      size: { w: WIDTH, h: HEIGHT },
      outline: (w, h) => dot(w / 2, h / 2, 17, PAPER).d,
      standIn: 'circle',
    },
  ],
});

export function track(index: number, dark = false): string {
  const palette = dark ? DARK : LIGHT;
  return palette[index % palette.length];
}

/** Follow first parents, reserving the trunk for main. A merge's second
 * parent keeps its original track even when its branch has been deleted. */
export function lanes(history: History): Map<string, number> {
  const index = new Map(history.commits.map(c => [c.id, c]));
  const assigned = new Map<string, number>();
  function walk(start: string, lane: number) {
    let c = index.get(start);
    while (c && !assigned.has(c.id)) {
      assigned.set(c.id, lane);
      c = index.get(c.parents[0]);
    }
  }
  [...history.branches.values()].forEach(walk);
  let free = history.branches.size;
  for (const c of [...history.commits].reverse())
    if (!assigned.has(c.id)) walk(c.id, free++);
  return assigned;
}

export function graph(
  history: History,
  selected: string,
  vertical: boolean,
  dark = false
): DiagramDoc {
  const tracks = lanes(history);
  const active = history.commits.find(c => c.key === selected);
  const trace = active ? ancestors(history, active.id) : null;
  const index = new Map(history.commits.map(c => [c.id, c]));
  const columns = new Map<string, number>();
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  for (const commit of history.commits) {
    const { id, key, subject, parents } = commit;
    const refs = [...history.branches]
      .filter(([, tip]) => tip === id)
      .map(([name]) => name);
    const lane = tracks.get(id) ?? 0;
    const row = Math.ceil(lane / 2) * (lane % 2 ? -1 : 1);
    const col = Math.max(-1, ...parents.map(p => columns.get(p) ?? -1)) + 1;
    columns.set(id, col);
    const label = (
      vertical ? [subject, id, ...refs] : [...refs, subject, id]
    ).join(', ');
    nodes.push({
      id: key,
      label,
      shape: 'custom:commit',
      w: WIDTH,
      h: HEIGHT,
      x: vertical ? 0 : col * 202,
      y: vertical ? 0 : row * 162,
      meta: {
        dark,
        hash: id,
        subject,
        lane,
        muted: trace !== null && !trace.has(id),
        ref:
          refs.length > 1 ? `${refs[0]} +${refs.length - 1}` : (refs[0] ?? ''),
        picked: selected === key,
        vertical,
      },
    });
    for (const [n, p] of parents.entries()) {
      const parent = index.get(p);
      if (!parent) continue;
      edges.push({
        id: `link-${key}-${n}`,
        from: parent.key,
        to: key,
        toHead: 'none',
        routing: 'straight',
        meta: {
          dark,
          muted: trace !== null && !trace.has(id),
          lane: n === 0 ? lane : (tracks.get(p) ?? 0),
          vertical,
        },
      });
    }
  }
  if (vertical) {
    // Reserve space for every lane, even when an imported log has more
    // than four active branches. A lane never shares its x with another.
    const offset = Math.max(0, ...tracks.values()) * 25;
    const labelX = Math.max(111, offset + 36);
    const depths = new Map(
      nodes.map(n => [n.id, columns.get(String(n.meta?.hash)) ?? 0])
    );
    nodes.sort((a, b) => (depths.get(a.id) ?? 0) - (depths.get(b.id) ?? 0));
    nodes.forEach((n, i) => {
      n.y = i * 49;
      n.w = labelX + 243;
      n.meta = { ...n.meta, labelX };
      n.h = 46;
    });
  }
  return {
    version: 1,
    kind: 'custom:git',
    direction: vertical ? 'TB' : 'LR',
    nodes,
    edges,
  };
}

function shorten(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : `${chars.slice(0, max - 1).join('')}…`;
}

function flag(
  x: number,
  y: number,
  name: string,
  ink: string,
  paper: string
): SceneElement[] {
  const ref = shorten(name, 12);
  const w = 48 + ref.length * 9;
  const left = x - w / 2;
  const top = y - 64;
  const a = left + 17;
  const b = top + 11;
  return [
    line(`M${x} ${top + 34}v12`, ink, 1.6),
    line(
      `M${left + 8} ${top}h${w - 16}q8 0 8 8v18q0 8 -8 8h-${w - 16}q-8 0 -8 -8v-18q0 -8 8 -8Z`,
      ink,
      1,
      paper
    ),
    line(`M${a} ${b}v11m0 0c0-7 9-2 9-11`, ink, 1.8),
    ...[
      [0, 0],
      [0, 12],
      [9, 0],
    ].map(([dx, dy]) => dot(a + dx, b + dy, 2.3, paper, ink, 1.7)),
    { ...word(x + 11, top + 22, ref, 15, ink, true), fontWeight: 550 },
  ];
}

/** Draw the SVG from the same scene items Drawsmith uses for focus,
 * hit testing, viewport changes, animation and the standalone export. */
export const railway: SceneTransform = (scene, { doc, geometry }) => {
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const edges = new Map(doc.edges.map(e => [e.id, e]));
  const centers = new Map(
    geometry.nodes.map(n => {
      const meta = nodes.get(n.id)?.meta;
      const offset = meta?.vertical ? 14 + Number(meta.lane) * 25 : n.w / 2;
      return [n.id, { x: n.x + offset, y: n.y + n.h / 2 }];
    })
  );
  return {
    ...scene,
    items: scene.items.map(item => {
      if (!item.id) return item;
      const edge = edges.get(item.id);
      if (edge) {
        const a = centers.get(edge.from);
        const b = centers.get(edge.to);
        if (!a || !b) return item;
        const bend = Math.round(Math.min(162, Math.abs(b.x - a.x) * 0.8));
        const my = (a.y + b.y) / 2;
        const controls = edge.meta?.vertical
          ? `${a.x} ${my} ${b.x} ${my}`
          : `${a.x + bend} ${a.y} ${b.x - bend} ${b.y}`;
        const path = `M${a.x} ${a.y}C${controls} ${b.x} ${b.y}`;
        const ink = track(Number(edge.meta?.lane), !!edge.meta?.dark);
        const width = edge.meta?.vertical ? 3.5 : 4.5;
        return {
          ...item,
          opacity: edge.meta?.muted ? 0.2 : 1,
          elements: [
            line(path, edge.meta?.dark ? NIGHT : PAPER, width + 5),
            line(path, ink, width),
          ],
        };
      }
      const meta = nodes.get(item.id)?.meta;
      const center = centers.get(item.id);
      if (!center || !meta) return item;
      const { x, y } = center;
      const dark = !!meta.dark;
      const ink = track(Number(meta.lane), dark);
      const labelInk = dark
        ? ink
        : LIGHT_TEXT[Number(meta.lane) % LIGHT_TEXT.length];
      const paper = dark ? NIGHT : PAPER;
      const text = dark ? '#f0f0f4' : '#24252d';
      const hashColor = dark ? '#a9aab8' : '#686a79';
      const hash = String(meta.hash);
      const fresh = hash.startsWith('new-');
      const elements: SceneElement[] = [];
      if (meta.vertical) {
        const labelX = Number(meta.labelX);
        const title = {
          ...word(labelX, y - 1, shorten(String(meta.subject), 16), 16, text),
          textAnchor: 'start' as const,
        };
        const hashLabel = {
          ...word(labelX, y + 15, shorten(hash, 11), 13, labelInk, true),
          textAnchor: 'start' as const,
        };
        if (meta.picked) elements.push(dot(x, y, 13, paper, ink, 1));
        elements.push(
          dot(x, y, 7, meta.ref || fresh ? ink : paper, ink, 3.5),
          title,
          hashLabel
        );
        if (meta.ref)
          elements.push({
            ...word(
              labelX + 239,
              y + 15,
              shorten(String(meta.ref), 15),
              14,
              labelInk,
              true
            ),
            textAnchor: 'end',
          });
        return { ...item, opacity: meta.muted ? 0.7 : 1, elements };
      }
      if (meta.picked || fresh)
        elements.push({ ...dot(x, y, 28, ink), opacity: 0.12 });
      if (meta.picked) elements.push(dot(x, y, 24, 'none', ink, 1.5));
      if (meta.ref || fresh) elements.push(dot(x, y, 17, paper, ink, 2));
      elements.push(dot(x, y, 12, ink, paper, 3.5));
      if (!meta.ref && !fresh) elements.push(dot(x, y, 5.5, paper));
      if (meta.ref)
        elements.push(...flag(x, y, String(meta.ref), labelInk, paper));
      const subject = shorten(String(meta.subject), 17);
      elements.push(
        word(x, y + 41, subject, 18.5, text),
        word(
          x,
          y + 64,
          shorten(hash, 12),
          15.5,
          fresh ? labelInk : hashColor,
          true
        )
      );
      return { ...item, opacity: meta.muted ? 0.7 : 1, elements };
    }),
  };
};
