import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  defineKind,
} from '@drawsmith/core';
import type {
  SceneElement,
  SceneGradient,
  ScenePath,
  SceneText,
  SceneTransform,
} from '@drawsmith/core/svg';
import { createTheme, type Theme } from '@drawsmith/core/theme';
import { SUBJECT_PITCH, subjectLines } from './commit-text';
import { ancestors, type Change, type History } from './history';

const LIGHT = [
  '#6655e6',
  '#049974',
  '#ea732b',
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
const DARK = ['#b39aff', '#63e4c7', '#ffac83', '#76baff', '#ddb778', '#f183bc'];
const PAPER = '#f8f9fc';
const NIGHT = '#0d111c';
export const THEME: Theme = createTheme({
  canvasPadding: 26,
  light: { background: PAPER, ink: '#22232a', selection: '#5446db' },
  dark: {
    background: NIGHT,
    ink: '#f3f6fa',
    edge: '#93a1b4',
    selection: '#f3f6fa',
  },
});

const WIDTH = 198;
const TIP_WIDTH = 216;
const HEIGHT = 143;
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
    fontWeight: mono ? 430 : 475,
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

export type Disclosure = 'files' | 'people' | '';

export function graph(
  history: History,
  selected: string,
  vertical: boolean,
  dark = false,
  compact = false,
  section: Disclosure = '',
  transfer?: { commit: { key: string }; destination: string } | null
): DiagramDoc {
  const tracks = lanes(history);
  const active = history.commits.find(c => c.key === selected);
  const trace = active ? ancestors(history, active.id) : null;
  const index = new Map(history.commits.map(c => [c.id, c]));
  const columns = new Map<string, number>();
  const byKey = new Map(history.commits.map(c => [c.key, c]));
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
    const picked = selected === key;
    const small = compact && !picked;
    const w = small
      ? 156
      : compact
        ? 172
        : picked
          ? 240
          : refs.length
            ? TIP_WIDTH
            : WIDTH;
    const details = commit.stats;
    const contributors = commit.coauthor
      ? [commit.author, commit.coauthor]
      : [commit.author];
    const expanded = picked ? section : '';
    const count =
      expanded === 'people'
        ? contributors.length
        : expanded === 'files'
          ? (details?.files ?? 0)
          : 0;
    const extra = picked
      ? (details ? 103 : 71) + (count ? count * 24 + 8 : 0)
      : 0;
    const h = small ? 118 : (refs.length ? HEIGHT : 105) + extra;
    const label = subject;
    nodes.push({
      id: key,
      label,
      shape: 'custom:commit',
      w,
      h,
      x: vertical ? 0 : col * (compact ? 194 : 266) + (WIDTH - w) / 2,
      y: vertical ? 0 : row * (compact ? 162 : 185) + (HEIGHT - h) / 2,
      meta: {
        dark,
        hash: id,
        compact: small,
        author: commit.author,
        contributors,
        changes: details?.changes ?? [],
        expanded,
        row,
        added: details?.added ?? 0,
        removed: details?.removed ?? 0,
        files: details?.files ?? 0,
        date: details?.date ?? '',
        original: commit.original ?? '',
        parents: parents.length,
        parent: parents[0] ?? '',
        merge: parents.length > 1,
        root: !parents.length,
        subject,
        lane,
        pending:
          transfer?.commit.key === key ||
          (!!transfer && history.branches.get(transfer.destination) === id),
        muted: transfer
          ? transfer.commit.key !== key &&
            history.branches.get(transfer.destination) !== id
          : trace !== null && !trace.has(id),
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
  // Keep long replays legible within the available width.
  if (!vertical && !compact && Math.max(...columns.values()) >= 5) {
    for (const node of nodes) {
      const col = columns.get(String(node.meta?.hash)) ?? 0;
      node.w = node.meta?.ref || node.meta?.picked ? 190 : 165;
      node.x = col * 218 + (156 - node.w) / 2;
    }
  }
  // Size the open card before positioning its neighbours. Portrait mode
  // reserves a separate column of tracks to the left of the card.
  for (const node of nodes) {
    const meta = node.meta;
    if (!meta) continue;
    const listRow = vertical && !meta.picked;
    const width = listRow
      ? 196
      : meta.compact
        ? 150
        : (vertical ? 253 : (node.w ?? WIDTH)) - 36;
    const lines = subjectLines(
      String(meta.subject),
      width,
      listRow ? 15.5 : meta.compact ? 17 : 18,
      meta.picked ? 6 : 1
    );
    meta.subjectLines = lines;
    const extra = (lines.length - 1) * SUBJECT_PITCH;
    if (extra) {
      node.h = (node.h ?? HEIGHT) + extra;
      node.y = (node.y ?? 0) - extra / 2;
    }
  }
  // Move adjacent lanes just far enough for the open disclosure.
  const open = nodes.find(n => n.meta?.picked);
  if (open && !vertical) {
    const gap = compact ? 162 : 185;
    const room = Math.max(
      0,
      ((open.h ?? 0) + (compact ? 118 : HEIGHT)) / 2 + 20 - gap
    );
    for (const n of nodes) {
      const direction = Math.sign(Number(n.meta?.row) - Number(open.meta?.row));
      n.y = (n.y ?? 0) + room * direction;
    }
  }
  if (vertical) {
    // Reserve space for every lane, even when an imported log has more
    // than four active branches. A lane never shares its x with another.
    const offset = Math.max(0, ...tracks.values()) * 25;
    const labelX = Math.max(93, offset + 46);
    const depths = new Map(
      nodes.map(n => [n.id, columns.get(String(n.meta?.hash)) ?? 0])
    );
    nodes.sort((a, b) => (depths.get(a.id) ?? 0) - (depths.get(b.id) ?? 0));
    let top = 0;
    for (const n of nodes) {
      n.y = top;
      n.w = labelX + 243;
      n.meta = { ...n.meta, labelX };
      if (!n.meta?.picked) n.h = 47;
      top += (n.h ?? 47) + 6;
    }
  }
  for (const node of nodes) {
    const commit = byKey.get(node.id);
    if (!commit || !node.meta) continue;
    const m = node.meta;
    const ref = String(m?.ref ?? '');
    const subject = (m.subjectLines as string[]).join(' ');
    let visible: string[];
    if (vertical && !m?.picked)
      visible = [subject, shorten(commit.id, 10), shorten(ref, 13)];
    else if (m?.compact)
      visible = [shorten(commit.id, 8), subject, shorten(ref, 15)];
    else {
      const copy = cardCopy(vertical ? { ...node, w: 253 } : node);
      visible = [
        copy.ref,
        copy.hash,
        subject,
        copy.caption,
        copy.author,
        copy.note,
        ...copy.items,
      ];
    }
    const extra = [
      commit.subject,
      commit.id,
      commit.author,
      ...[...history.branches]
        .filter(([, tip]) => tip === commit.id)
        .map(([name]) => name),
    ].filter(value => !visible.includes(value));
    if (m?.picked) extra.push('Expanded');
    node.label = [...visible, ...extra].filter(Boolean).join(', ');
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

function rect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke = 'none',
  width = 1
): ScenePath {
  return line(
    `M${x + r} ${y}h${w - r * 2}q${r} 0 ${r} ${r}v${h - r * 2}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}Z`,
    stroke,
    width,
    fill
  );
}
function flag(
  x: number,
  y: number,
  name: string,
  ink: string,
  paper: string,
  start = false
): SceneElement[] {
  const ref = shorten(name, 15);
  const a = start ? x : x - (ref.length * 9.3 + 21) / 2 + 2;
  return [
    line(`M${a} ${y - 6}v12m0 0c0-7 9-2 9-11`, ink, 1.9),
    ...[
      [0, -6],
      [0, 6],
      [9, -5],
    ].map(([dx, dy]) => dot(a + dx, y + dy, 2.25, paper, ink, 1.8)),
    {
      ...word(a + 21, y + 5, ref, 15.5, ink, true),
      textAnchor: 'start',
      fontWeight: 510,
    },
  ];
}

function commitIcon(
  x: number,
  y: number,
  ink: string,
  merge: boolean
): SceneElement[] {
  if (merge)
    return [
      line(`M${x - 5} ${y - 5}v10m0-10q0 6 11 9`, ink, 1.9),
      dot(x - 5, y - 6, 2.8, ink),
      dot(x - 5, y + 6, 2.8, ink),
      dot(x + 6, y + 4, 2.8, ink),
    ];
  return [
    line(`M${x - 10} ${y}h5m10 0h5`, ink, 2.1),
    dot(x, y, 5, 'none', ink, 2.3),
  ];
}

function gradient(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  colors: string[]
): SceneGradient {
  return {
    type: 'linearGradient',
    id,
    gradientUnits: 'userSpaceOnUse',
    x1,
    y1,
    x2,
    y2,
    children: colors.map((stopColor, i) => ({
      type: 'stop',
      stopColor,
      offset: i / (colors.length - 1),
    })),
  };
}

function port(x: number, y: number, color: string, base: string) {
  return [dot(x, y, 6.2, base, color, 1.7), dot(x, y, 3.1, color)];
}

function more(x: number, y: number, color: string): SceneElement[] {
  return [
    ...[-6, 0, 6].map(dx => dot(x + dx, y, 1.8, color)),
    {
      ...rect(x - 16, y - 16, 32, 32, 7, 'transparent'),
      'data-drawsmith-piece': 'more',
    },
  ];
}

function leftText(
  x: number,
  y: number,
  value: string,
  size: number,
  color: string,
  mono = false
): SceneText {
  return { ...word(x, y, value, size, color, mono), textAnchor: 'start' };
}

/** Visible labels, in SVG reading order, also lead the accessible name. */
function cardCopy(n: DiagramNode, includeFolded = false) {
  const m = n.meta ?? {};
  const w = n.w ?? WIDTH;
  const hash = String(m.hash);
  const count = Number(m.files);
  const date = String(m.date ?? '');
  const caption = m.merge
    ? `Merge · ${m.parents} parents`
    : m.original
      ? `From ${String(m.original).slice(0, 8)}`
      : hash.startsWith('new-')
        ? 'Simulated'
        : m.picked
          ? m.root
            ? 'Initial commit'
            : `Parent ${String(m.parent).slice(0, 8)}`
          : String(m.author);
  const items: string[] = [];
  const contributors = m.contributors as string[];
  const changes = m.changes as Change[];
  if (m.picked) {
    if (count) {
      items.push('Files changed', String(count));
      if (includeFolded || m.expanded === 'files')
        for (const [path, add, del] of changes) {
          items.push(shorten(path, w < 205 ? 10 : 15), `+${add}`, `−${del}`);
        }
    }
    items.push('Contributors', String(contributors.length));
    if (includeFolded || m.expanded === 'people')
      for (const [i, name] of contributors.entries()) {
        items.push(
          shorten(name, w < 205 ? 11 : 17),
          i ? 'Co-author' : 'Author'
        );
      }
  }
  return {
    ref: shorten(String(m.ref), Math.min(15, Math.floor((w - 74) / 9))),
    hash: shorten(hash, 10),
    lines: m.subjectLines as string[],
    caption: count
      ? `+${m.added} −${m.removed}`
      : shorten(caption, Math.floor((w - 30) / 8.4)),
    author: m.picked
      ? shorten(String(m.author), Math.floor((w - 33) / 8.5))
      : '',
    note: m.picked && w >= 202 ? date : '',
    items,
  };
}

function card(
  n: DiagramNode,
  x: number,
  y: number,
  ports: SceneElement[]
): SceneElement[] {
  const m = n.meta ?? {};
  const hash = String(m.hash);
  const fresh = hash.startsWith('new-');
  const dark = !!m.dark;
  const lane = Number(m.lane) % LIGHT.length;
  const ink = track(lane, dark);
  const label = dark ? ink : LIGHT_TEXT[lane];
  const title = dark ? '#f8f9ff' : '#171c2c';
  const caption = dark ? '#b5bfd3' : '#535f74';
  const surface = dark ? '#1a1f2e' : '#ffffff';
  const edge = dark ? '#455068' : '#bec8db';
  const color = dark
    ? ['#30294a', '#163b40', '#402e32', '#233352', '#433929', '#392739'][lane]
    : ['#f0ecff', '#defaf4', '#fff0e7', '#eaf4ff', '#fff4e1', '#ffebf4'][lane];
  const copy = cardCopy(n, true);
  const ref = copy.ref;
  const w = n.w ?? WIDTH;
  const h = n.h ?? HEIGHT;
  const l = x - w / 2,
    r = l + w,
    t = y - h / 2;
  const a = l + 18;
  const top = t + (ref ? 38 : 0);
  const id = `commit-${n.id}`;
  const elements: SceneElement[] = [
    gradient(id, l, t, r, t + h, [color, surface, surface]),
    {
      ...rect(l, t + 5, w, h, 15, dark ? '#02040c' : '#293148'),
      fillOpacity: dark ? 0.3 : 0.06,
      'data-drawsmith-piece': 'rim',
    },
    {
      ...rect(
        l,
        t,
        w,
        h,
        15,
        `url(#${id}) ${surface}`,
        m.picked || ref || fresh ? ink : edge,
        m.picked ? 2 : 1.45
      ),
      'data-drawsmith-piece': 'body',
      strokeOpacity: m.picked || fresh ? 1 : ref ? 0.78 : 0.84,
    },
  ];
  if (m.picked || m.pending || fresh)
    elements.push({
      ...rect(l - 5, t - 5, w + 10, h + 10, 20, 'none', ink, 2),
      strokeOpacity: m.pending ? 1 : 0.48,
      'data-drawsmith-piece': 'rim',
    });
  const band: SceneElement[] = [];
  const left: SceneElement[] = [];
  const right = more(r - 23, t + 21, ref ? label : caption);
  if (ref) {
    band.push(
      {
        ...line(
          'M' +
            l +
            ' ' +
            (t + 39) +
            'v-24q0-15 15-15h' +
            (w - 30) +
            'q15 0 15 15v24Z',
          'none',
          0,
          ink
        ),
        fillOpacity: dark ? 0.115 : 0.075,
      },
      {
        ...line(`M${l} ${t + 39}h${w}`, ink, 1.15),
        strokeOpacity: 0.32,
      }
    );
    left.push(...flag(a + 4, t + 19, ref, label, color, true));
  }
  left.push(
    ...commitIcon(a + 10, top + 23, label, !!m.merge),
    {
      ...leftText(a + 30, top + 28, copy.hash, 15.5, label, true),
      fontWeight: 470,
    },
    { ...leftText(a, top + 58, copy.lines[0], 18, title), fontWeight: 555 }
  );
  const summaryY = top + (copy.lines.length - 1) * SUBJECT_PITCH;
  const continuation: SceneElement[] = copy.lines.slice(1).map((text, i) => ({
    ...leftText(a, top + 58 + (i + 1) * SUBJECT_PITCH, text, 18, title),
    fontWeight: 555,
  }));
  const captionGroup = continuation.length ? continuation : left;
  if (m.files) {
    const added = Number(m.added),
      removed = Number(m.removed);
    const plus = dark ? '#72e6b0' : '#00734d',
      minus = dark ? '#ff9b9e' : '#b02f45';
    const pos = String(added),
      neg = String(removed);
    captionGroup.push(
      leftText(a, summaryY + 86, `+${pos}`, 14.5, plus, true),
      leftText(
        a + 18 + pos.length * 8.8,
        summaryY + 86,
        `−${neg}`,
        14.5,
        minus,
        true
      )
    );
    // Five segments encode the proportion of additions to deletions.
    if (w >= 182) {
      const greens = !added
        ? 0
        : removed
          ? Math.min(
              4,
              Math.max(1, Math.round((5 * added) / (added + removed)))
            )
          : 5;
      for (let i = 0; i < 5; i++)
        right.push({
          ...rect(
            r - 71 + i * 11,
            summaryY + 76,
            9,
            10,
            2,
            i < greens ? plus : minus
          ),
          fillOpacity: 0.83,
        });
    }
  } else {
    captionGroup.push(leftText(a, summaryY + 85, copy.caption, 14.5, caption));
  }
  // Only the band stretches. The labels and tools retain their insets.
  elements.push({
    type: 'g',
    className: 'commit-summary',
    children: [
      { type: 'g', className: 'commit-band', children: band },
      { type: 'g', className: 'commit-left', children: left },
      { type: 'g', className: 'commit-right', children: right },
    ],
  });
  if (m.picked) {
    const details = summaryY + 101;
    const meta: SceneElement[] = [
      ...continuation,
      { ...line(`M${a} ${details}H${r - 18}`, edge, 1), strokeOpacity: 0.7 },
      leftText(a, details + 23, copy.author, 15.5, title),
    ];
    if (copy.note)
      meta.push({
        ...word(r - 18, details + 23, copy.note, 14.5, caption),
        textAnchor: 'end',
      });
    let cursor = details + 34;
    const items = copy.items.slice();
    function disclosure(key: 'files' | 'people', count: number) {
      const expanded = m.expanded === key;
      const row = cursor;
      const small = w < 205;
      const size = small ? 13.2 : 15.5;
      const dx = r - 25;
      const header: SceneElement[] = [
        {
          ...rect(l + 10, row, w - 20, 29, 7, ink),
          fillOpacity: expanded ? 0.15 : 0.055,
        },
        leftText(a + 1, row + 20, items.shift() ?? '', size, title),
        word(r - 49, row + 20, items.shift() ?? '', size, label, true),
        line(
          expanded
            ? `M${dx - 4} ${row + 17}l4-4 4 4`
            : `M${dx - 4} ${row + 13}l4 4 4-4`,
          caption,
          1.85
        ),
        {
          ...rect(l + 10, row, w - 20, 29, 7, 'transparent'),
          'data-drawsmith-piece': key,
        },
      ];
      cursor += 32;
      const list: SceneElement[] = [];
      for (let i = 0; i < count; i++) {
        const yy = i * 24 + 17;
        const name = items.shift() ?? '';
        list.push(leftText(a + 1, yy, name, small ? 12.5 : 15, caption));
        if (key === 'files') {
          list.push(
            {
              ...word(
                r - (small ? 52 : 58),
                yy,
                items.shift() ?? '',
                small ? 12 : 14.5,
                dark ? '#72e6b0' : '#00734d',
                true
              ),
              textAnchor: 'end',
            },
            {
              ...word(
                r - 18,
                yy,
                items.shift() ?? '',
                small ? 12 : 14.5,
                dark ? '#ff9b9e' : '#ad2644',
                true
              ),
              textAnchor: 'end',
            }
          );
        } else
          list.push({
            ...word(r - 18, yy, items.shift() ?? '', small ? 12 : 14.5, label),
            textAnchor: 'end',
          });
      }
      // Keep both headers mounted. Collapsed text has no hit area, and the
      // accessible name above includes only the rows currently being read.
      meta.push({
        type: 'g',
        className: `commit-${key}`,
        children: [
          ...header,
          {
            type: 'g',
            transform: `translate(0 ${cursor})`,
            pointerEvents: 'none',
            children: [
              {
                type: 'g',
                className: expanded ? 'commit-items' : 'folded-items',
                transform: `scale(1 ${expanded ? 1 : 0})`,
                opacity: expanded ? 1 : 0,
                children: list,
              },
            ],
          },
        ],
      });
      if (expanded) cursor += 24 * count + 8;
    }
    if (m.files) disclosure('files', Number(m.files));
    disclosure('people', (m.contributors as string[]).length);
    elements.push({ type: 'g', className: 'commit-extra', children: meta });
  }
  return [...elements, ...ports];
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
      return [
        n.id,
        {
          x: n.x + offset,
          y: n.y + n.h / 2,
          half: meta?.compact ? 73 : n.w / 2,
        },
      ];
    })
  );
  // Allocate separate sockets at forks and merges. Edge geometry and the
  // socket drawings are computed together, including in the exported SVG.
  const ports = new Map<string, SceneElement[]>();
  const lines = new Map<string, SceneElement[]>();
  const linked = new Map<string, string[]>();
  for (const edge of edges.values()) {
    for (const [key, neighbor] of [
      [`${edge.from}-out`, edge.to],
      [`${edge.to}-in`, edge.from],
    ]) {
      const list = linked.get(key) ?? [];
      list.push(neighbor);
      linked.set(key, list);
    }
  }
  function socket(key: string, peer: string, out: boolean, color: string) {
    const center = centers.get(key);
    if (!center) return;
    const list = linked.get(key + (out ? '-out' : '-in')) ?? [];
    list.sort((a, b) => (centers.get(a)?.y ?? 0) - (centers.get(b)?.y ?? 0));
    const idx = list.indexOf(peer);
    const gap = Math.min(
      22,
      (nodes.get(key)?.meta?.compact ? 17 : 42) / list.length
    );
    const straight = list.findIndex(id => centers.get(id)?.y === center.y);
    const delta = idx - (straight < 0 ? (list.length - 1) / 2 : straight);
    const y = center.y + delta * gap;
    const x = center.x + center.half * (out ? 1 : -1);
    const parts = ports.get(key) ?? [];
    parts.push({
      type: 'g',
      className: out ? 'port-right' : 'port-left',
      children: port(x, y, color, nodes.get(key)?.meta?.dark ? NIGHT : PAPER),
    });
    ports.set(key, parts);
    return { x, y };
  }
  for (const edge of edges.values()) {
    const dark = !!edge.meta?.dark;
    const ink = track(Number(edge.meta?.lane), dark);
    const vertical = edge.meta?.vertical;
    const a = vertical
      ? centers.get(edge.from)
      : socket(edge.from, edge.to, true, ink);
    const b = vertical
      ? centers.get(edge.to)
      : socket(edge.to, edge.from, false, ink);
    if (!a || !b || !edge.id) continue;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const r = Math.min(24, Math.abs(dx) * 0.44, Math.abs(b.y - a.y) / 2);
    const mx = a.x + dx / 2;
    const dir = Math.sign(b.y - a.y);
    const d = vertical
      ? `M${a.x} ${a.y}C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`
      : `M${a.x} ${a.y}H${mx - r}Q${mx} ${a.y} ${mx} ${a.y + dir * r}V${b.y - dir * r}Q${mx} ${b.y} ${mx + r} ${b.y}H${b.x}`;
    lines.set(edge.id, [
      { ...line(d, dark ? NIGHT : PAPER, 7), strokeOpacity: 0.55 },
      line(d, ink, vertical ? 3.5 : 2.8),
    ]);
  }
  return {
    ...scene,
    items: scene.items.map(item => {
      if (!item.id) return item;
      const linework = lines.get(item.id);
      if (linework)
        return {
          ...item,
          opacity: edges.get(item.id)?.meta?.muted ? 0.2 : 1,
          elements: linework,
        };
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

      const hash = String(meta.hash);
      const fresh = hash.startsWith('new-');
      const elements: SceneElement[] = [];
      if (meta.vertical) {
        const labelX = Number(meta.labelX);
        const full = !!meta.ref;
        const surface = dark ? '#1a2030' : '#fff';
        const start = labelX;
        elements.push(dot(x, y, 7, full || fresh ? ink : paper, ink, 3.5));
        const n = nodes.get(item.id);
        if (meta.picked && n) {
          elements.push(
            dot(x, y, 13, 'none', ink, 1.7),
            ...card({ ...n, w: 253 }, labelX + 113, y, [])
          );
        } else {
          elements.push(
            {
              ...rect(
                labelX - 14,
                y - 23,
                257,
                46,
                10,
                surface,
                full || fresh ? ink : 'none',
                1.2
              ),
              fillOpacity: full || fresh ? 1 : 0.43,
              strokeOpacity: 0.65,
              'data-drawsmith-piece': 'body',
            },
            {
              ...leftText(
                start,
                y - 2,
                (meta.subjectLines as string[])[0],
                15.5,
                text
              ),
              fontWeight: 545,
            },
            leftText(start, y + 16, shorten(hash, 10), 13.5, labelInk, true),
            ...more(labelX + 221, y, labelInk)
          );
          if (full)
            elements.push({
              ...word(
                labelX + 195,
                y + 16,
                shorten(String(meta.ref), 13),
                13.5,
                labelInk,
                true
              ),
              textAnchor: 'end',
            });
        }
        return { ...item, opacity: meta.muted ? 0.62 : 1, elements };
      }
      if (!meta.compact) {
        const n = nodes.get(item.id);
        return n
          ? {
              ...item,
              opacity: meta.muted ? 0.56 : 1,
              elements: card(n, x, y, ports.get(item.id) ?? []),
            }
          : item;
      }
      const full = !!meta.ref;
      const surface = dark ? '#22252e' : '#ffffff';
      const border = dark ? '#494d5c' : '#cfd5e0';
      const w = 146;
      const h = 44;
      const r = 21;
      const left = x - w / 2;
      const top = y - h / 2;
      const label = (meta.subjectLines as string[])[0];
      const fill = full ? labelInk : surface;
      const solidText = dark ? '#14151a' : '#ffffff';
      const offset = 19;
      const labelY = y;
      const tint = full ? solidText : labelInk;
      const title = word(x, y + 47, label, 17, text);

      if (meta.picked || fresh)
        elements.push(
          rect(left - 5, top - 5, w + 10, h + 10, r + 5, 'none', ink, 2)
        );
      elements.push(
        {
          ...rect(left, top + 3, w, h, r, dark ? '#000000' : '#253152'),
          opacity: dark ? 0.32 : 0.065,
        },
        {
          ...rect(
            left,
            top,
            w,
            h,
            r,
            fill,
            full ? fill : fresh || meta.picked ? ink : border,
            1.45
          ),
          'data-drawsmith-piece': 'body',
        },
        ...commitIcon(left + offset, labelY, tint, !!meta.merge),
        {
          ...word(
            left + offset + 18,
            labelY + 5,
            shorten(hash, 8),
            14.5,
            tint,
            true
          ),
          textAnchor: 'start',
          fontWeight: 510,
        },
        { ...title, fontWeight: 550 },
        ...more(x + 53, y, tint)
      );
      if (full)
        elements.push(...flag(x, top - 18, String(meta.ref), labelInk, paper));
      elements.push(...(ports.get(item.id) ?? []));
      return { ...item, opacity: meta.muted ? 0.54 : 1, elements };
    }),
  };
};
