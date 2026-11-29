/**
 * A PlantUML activity diagram, in the current syntax, to a flowchart
 * document. The flow is followed as PlantUML draws it: each step joins the
 * ends left open by the one before, so an `if` leaves one end per branch
 * and the next step joins them all, a `while` or `repeat` draws its line
 * back, and a `fork` opens on one bar and closes on another.
 *
 * Shapes: `start` is a filled disc (`initial`), `stop` and `end` the
 * final disc, an action a rounded box, a decision a diamond, a fork or
 * join a bar, a connector a small circle, a note a note tied by a dashed
 * line. Swimlanes and partitions are frames.
 *
 * Ids: nodes are `node:<n>`, notes `note:<n>`, lines `link:<n>`, lanes
 * `lane:<n>` and partitions `group:<n>`, each counted in source order; a
 * connector is `connector:<name>`. PlantUML gives an activity no id, so
 * none of these can meet one written in the text.
 */
import type { Span } from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  BuiltinShape,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  NodeStyle,
} from '../model/types';
import type { Walk } from './common';
import { invalid, next, once, shared, until } from './common';
import { plainText } from './labels';
import type { Line } from './source';
import { mergeStyles, readInline, readLinkStyle, skinStyle } from './style';

/** An end of the flow waiting for the next step. */
interface End {
  from: string;
  label?: string;
}

type Block =
  | {
      kind: 'if';
      line: Line;
      /** The decision the next `elseif` or `else` leaves from. */
      decision: string;
      branches: End[][];
      hasElse: boolean;
    }
  | {
      kind: 'switch';
      line: Line;
      decision: string;
      branches: End[][];
      started: boolean;
    }
  | { kind: 'while'; line: Line; decision: string }
  | {
      kind: 'repeat';
      line: Line;
      start?: string;
      backward?: { text: string; span: Span };
    }
  | {
      kind: 'fork';
      line: Line;
      bar: string;
      at: End[];
      branches: End[][];
      split: boolean;
    }
  | { kind: 'group'; line: Line; group: string; close: RegExp };

/** How an action's last character shapes it. */
const ENDS: Record<string, BuiltinShape> = {
  ';': 'round',
  '|': 'rect',
  '<': 'receiveSignal',
  '>': 'sendSignal',
  '/': 'parallelogram',
  '\\': 'parallelogram',
  ']': 'rect',
  '}': 'hexagon',
};

const BAR = { long: 72, short: 8 };

export function plantActivityToDoc(w: Walk): DiagramDoc {
  const { say } = w;
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const groups: DiagramGroup[] = [];
  const lanes = new Map<string, string>();
  const blocks: Block[] = [];
  const roles = new Map<string, string>();
  let ends: End[] = [];
  let count = 0;
  let notes = 0;
  let links = 0;
  let parts = 0;
  let lane: string | undefined;
  let arrow: {
    label?: string;
    style?: EdgeStyle;
    dash?: boolean;
    hidden?: boolean;
  } = {};
  let last: string | undefined;
  /** Repeats whose first step is the next one made. */
  const waiting: Extract<Block, { kind: 'repeat' }>[] = [];
  const across = w.direction === 'LR';

  const text = (raw: string, at: Span): string => plainText(say, raw, at);
  const groupNow = (): string | undefined => {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i] as Block;
      if (b.kind === 'group') return b.group;
    }
    return lane;
  };

  const link = (from: string, to: string, label?: string): void => {
    const edge: DiagramEdge = { id: `link:${links++}`, from, to };
    const words = label ?? arrow.label;
    if (words) edge.label = words;
    if (arrow.style) edge.style = arrow.style;
    if (arrow.dash) edge.dash = true;
    if (arrow.hidden) edge.hidden = true;
    edges.push(edge);
  };

  /** Makes a step, joins the open ends to it, and leaves it the one open
   *  end. */
  const add = (
    node: Omit<DiagramNode, 'id'>,
    role: string,
    id = `node:${count++}`
  ): string => {
    if (!nodes.some(n => n.id === id)) {
      const g = groupNow();
      nodes.push({ id, ...node, ...(g ? { group: g } : {}) });
      roles.set(id, role);
    }
    for (const e of ends) link(e.from, id, e.label);
    arrow = {};
    ends = [{ from: id }];
    if (role !== 'bar') last = id;
    for (const r of waiting.splice(0)) r.start = id;
    return id;
  };
  const bar = (): Omit<DiagramNode, 'id'> => ({
    label: '',
    shape: 'bar',
    w: across ? BAR.short : BAR.long,
    h: across ? BAR.long : BAR.short,
  });

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    // An action, maybe over several lines, maybe with a colour first.
    const action = /^(#[^:]*)?:(.*)$/s.exec(t);
    if (action) {
      let body = action[2] as string;
      const first = line;
      while (!/[;|<>/\\\]}]$/.test(body)) {
        const more = next(w);
        if (!more) {
          say(
            'unclosed-block',
            'info',
            'This action never ends with ";"; it was ended at the end of the diagram.',
            first.span
          );
          body += ';';
          break;
        }
        body += `\n${more.text}`;
      }
      const mark = body.slice(-1);
      const shape = ENDS[mark] ?? 'round';
      if (mark !== ';' && mark !== '|')
        once(
          w,
          `action-${mark}`,
          'approximate-shape',
          `An action ending in "${mark}" is drawn as the nearest shape the document has.`,
          first.span
        );
      const node: Omit<DiagramNode, 'id'> = {
        label: text(body.slice(0, -1), first.span),
        shape,
      };
      if (action[1]) {
        const s = readInline(action[1], first.span, say, w.styled);
        if (Object.keys(s).length) node.style = s;
      }
      add(node, 'activity');
      continue;
    }

    if (/^start$/i.test(t)) {
      ends = [];
      add({ shape: 'initial', w: 20, h: 20 }, 'start');
      continue;
    }
    if (/^(stop|end)$/i.test(t)) {
      if (/^end$/i.test(t))
        once(
          w,
          'flow-end',
          'approximate-shape',
          'The end of one flow ("end") is drawn as the final node.',
          line.span
        );
      add({ shape: 'final', w: 24, h: 24 }, 'stop');
      ends = [];
      continue;
    }
    if (/^kill$/i.test(t)) {
      add({ label: '', shape: 'cross', w: 20, h: 20 }, 'stop');
      ends = [];
      continue;
    }
    if (/^detach$/i.test(t)) {
      ends = [];
      continue;
    }
    const connector = /^\(([^()]+)\)$/.exec(t);
    if (connector) {
      const name = (connector[1] as string).trim();
      const id = `connector:${name}`;
      const known = nodes.some(n => n.id === id);
      // A connector met again picks the flow up where it was left.
      if (known && ends.length === 0) ends = [{ from: id }];
      else
        add(
          {
            label: name.slice(0, LIMITS.textLength),
            shape: 'circle',
            w: 28,
            h: 28,
          },
          'connector',
          id
        );
      continue;
    }

    const arrowLine = /^-(?:\[([^\]]*)\])?-?>\s*(.*?);?\s*$/.exec(t);
    if (arrowLine) {
      arrow = {};
      if (arrowLine[1] !== undefined) {
        const s = readLinkStyle(arrowLine[1], line.span, say, w.styled);
        if (s.style) arrow.style = s.style;
        if (s.dash) arrow.dash = true;
        if (s.hidden) arrow.hidden = true;
      }
      const words = (arrowLine[2] as string).trim();
      if (words) arrow.label = text(words, line.span);
      continue;
    }

    const iff =
      /^if\s*\((.*?)\)\s*(?:(?:is|equals)\s*\((.*?)\)\s*)?then\b\s*(?:\((.*)\))?\s*$/i.exec(
        t
      );
    if (iff) {
      const cond = `${iff[1] as string}${iff[2] ? ` ${iff[2]}` : ''}`;
      const d = add(
        { label: text(cond, line.span), shape: 'diamond' },
        'decision'
      );
      ends = [
        { from: d, ...(iff[3] ? { label: text(iff[3], line.span) } : {}) },
      ];
      blocks.push({
        kind: 'if',
        line,
        decision: d,
        branches: [],
        hasElse: false,
      });
      continue;
    }
    const elseif =
      /^else\s*if\s*\((.*?)\)\s*(?:(?:is|equals)\s*\((.*?)\)\s*)?then\b\s*(?:\((.*)\))?\s*$/i.exec(
        t
      );
    if (elseif) {
      const b = blocks[blocks.length - 1];
      if (b?.kind !== 'if') {
        say(
          'invalid-line',
          'warning',
          'An "elseif" outside an "if"; it was skipped.',
          line.span
        );
        continue;
      }
      b.branches.push(ends);
      ends = [{ from: b.decision }];
      const d = add(
        { label: text(elseif[1] as string, line.span), shape: 'diamond' },
        'decision'
      );
      b.decision = d;
      ends = [
        {
          from: d,
          ...(elseif[3] ? { label: text(elseif[3], line.span) } : {}),
        },
      ];
      continue;
    }
    const els = /^else\b\s*(?:\((.*)\))?\s*$/i.exec(t);
    if (els) {
      const b = blocks[blocks.length - 1];
      if (b?.kind !== 'if' || b.hasElse) {
        say(
          'invalid-line',
          'warning',
          'An "else" outside an "if"; it was skipped.',
          line.span
        );
        continue;
      }
      b.branches.push(ends);
      b.hasElse = true;
      ends = [
        {
          from: b.decision,
          ...(els[1] ? { label: text(els[1], line.span) } : {}),
        },
      ];
      continue;
    }
    if (/^end\s*if$/i.test(t)) {
      const b = close('if', line);
      if (b?.kind !== 'if') continue;
      b.branches.push(ends);
      if (!b.hasElse) b.branches.push([{ from: b.decision }]);
      ends = b.branches.flat();
      continue;
    }

    const sw = /^switch\s*\((.*)\)\s*$/i.exec(t);
    if (sw) {
      const d = add(
        { label: text(sw[1] as string, line.span), shape: 'diamond' },
        'decision'
      );
      ends = [];
      blocks.push({
        kind: 'switch',
        line,
        decision: d,
        branches: [],
        started: false,
      });
      continue;
    }
    const cs = /^case\s*\((.*)\)\s*$/i.exec(t);
    if (cs) {
      const b = blocks[blocks.length - 1];
      if (b?.kind !== 'switch') {
        say(
          'invalid-line',
          'warning',
          'A "case" outside a "switch"; it was skipped.',
          line.span
        );
        continue;
      }
      if (b.started) b.branches.push(ends);
      b.started = true;
      ends = [{ from: b.decision, label: text(cs[1] as string, line.span) }];
      continue;
    }
    if (/^end\s*switch$/i.test(t)) {
      const b = close('switch', line);
      if (b?.kind !== 'switch') continue;
      if (b.started) b.branches.push(ends);
      ends = b.branches.flat();
      continue;
    }

    const wh = /^while\s*\((.*?)\)\s*(?:is\s*\((.*)\))?\s*$/i.exec(t);
    if (wh) {
      const d = add(
        { label: text(wh[1] as string, line.span), shape: 'diamond' },
        'decision'
      );
      ends = [{ from: d, ...(wh[2] ? { label: text(wh[2], line.span) } : {}) }];
      blocks.push({ kind: 'while', line, decision: d });
      continue;
    }
    const endwhile = /^end\s*while\b\s*(?:\((.*)\))?\s*$/i.exec(t);
    if (endwhile) {
      const b = close('while', line);
      if (b?.kind !== 'while') continue;
      for (const e of ends) link(e.from, b.decision, e.label);
      arrow = {};
      ends = [
        {
          from: b.decision,
          ...(endwhile[1] ? { label: text(endwhile[1], line.span) } : {}),
        },
      ];
      continue;
    }

    if (/^repeat$/i.test(t)) {
      const b: Extract<Block, { kind: 'repeat' }> = { kind: 'repeat', line };
      blocks.push(b);
      waiting.push(b);
      continue;
    }
    const backward = /^backward\s*:(.*);$/i.exec(t);
    if (backward) {
      const b = blocks[blocks.length - 1];
      if (b?.kind === 'repeat')
        b.backward = { text: backward[1] as string, span: line.span };
      else
        say(
          'invalid-line',
          'warning',
          'A "backward" step outside a "repeat"; it was skipped.',
          line.span
        );
      continue;
    }
    const rw =
      /^repeat\s*while\s*(?:\((.*?)\))?\s*(?:is\s*\((.*?)\))?\s*(?:not\s*\((.*?)\))?\s*$/i.exec(
        t
      );
    if (rw) {
      const b = close('repeat', line);
      if (b?.kind !== 'repeat') continue;
      const d = add(
        { label: rw[1] ? text(rw[1], line.span) : '', shape: 'diamond' },
        'decision'
      );
      const yes = rw[2] ? text(rw[2], line.span) : undefined;
      let back = d;
      if (b.backward) {
        const id = `node:${count++}`;
        nodes.push({
          id,
          label: text(b.backward.text, b.backward.span),
          shape: 'round',
          ...(groupNow() ? { group: groupNow() as string } : {}),
        });
        roles.set(id, 'activity');
        link(d, id, yes);
        back = id;
      }
      link(back, b.start ?? d, b.backward ? undefined : yes);
      ends = [{ from: d, ...(rw[3] ? { label: text(rw[3], line.span) } : {}) }];
      continue;
    }

    if (/^(fork|split)$/i.test(t)) {
      const split = /^split$/i.test(t);
      const at = ends;
      const f = split ? '' : add(bar(), 'bar');
      blocks.push({ kind: 'fork', line, bar: f, at, branches: [], split });
      if (split) ends = at;
      continue;
    }
    if (/^(fork|split)\s+again$/i.test(t)) {
      const b = blocks[blocks.length - 1];
      if (b?.kind !== 'fork') {
        say(
          'invalid-line',
          'warning',
          `"${t}" outside a fork; it was skipped.`,
          line.span
        );
        continue;
      }
      b.branches.push(ends);
      ends = b.split ? b.at : [{ from: b.bar }];
      continue;
    }
    const endFork = /^(?:end\s*(fork|merge|split)|fork\s+end)\b.*$/i.exec(t);
    if (endFork) {
      const b = close('fork', line);
      if (b?.kind !== 'fork') continue;
      b.branches.push(ends);
      ends = b.branches.flat();
      if (!b.split && !/merge/i.test(t)) add(bar(), 'bar');
      continue;
    }

    const lanes_ = /^\|(?:(#[^|]+)\|)?([^|]+)\|\s*(.*)$/.exec(t);
    if (lanes_) {
      const name = (
        (lanes_[3] as string).trim() || (lanes_[2] as string)
      ).trim();
      let id = lanes.get(name);
      if (!id) {
        id = `lane:${lanes.size}`;
        lanes.set(name, id);
        const g: DiagramGroup = { id, label: text(name, line.span) };
        if (lanes_[1]) {
          const s = readInline(lanes_[1], line.span, say, w.styled);
          if (Object.keys(s).length) g.style = s;
        }
        groups.push(g);
        once(
          w,
          'lanes',
          'approximate-position',
          'Swimlanes are drawn as frames, each round its own steps; layout places them.',
          line.span
        );
      }
      lane = id;
      continue;
    }

    const part =
      /^(partition|group|package|rectangle|card)\s+(.*?)\s*(#\S+)?\s*(\{)?\s*$/i.exec(
        t
      );
    if (part && (part[4] || /^(?:group|partition)\b/i.test(t))) {
      const id = `group:${parts++}`;
      const g: DiagramGroup = {
        id,
        label: text((part[2] as string).replace(/^"|"$/g, ''), line.span),
      };
      const parent = groupNow();
      if (parent) g.group = parent;
      if (part[3]) {
        const s = readInline(part[3], line.span, say, w.styled);
        if (Object.keys(s).length) g.style = s;
      }
      groups.push(g);
      blocks.push({
        kind: 'group',
        line,
        group: id,
        close: part[4] ? /^\}$/ : /^end\s*(?:group|partition)$/i,
      });
      continue;
    }
    const top = blocks[blocks.length - 1];
    if (top?.kind === 'group' && top.close.test(t)) {
      blocks.pop();
      continue;
    }

    const note =
      /^(floating\s+)?note\s+(left|right|top|bottom)?\s*(#\S+)?\s*(?::(.*))?$/i.exec(
        t
      );
    if (note) {
      const words =
        note[4] !== undefined
          ? note[4].trim()
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      if (note[3]) w.styled.note('the colour of a note', line.span);
      const id = `note:${notes++}`;
      const g = groupNow();
      nodes.push({
        id,
        label: text(words, line.span),
        shape: 'note',
        ...(g ? { group: g } : {}),
      });
      roles.set(id, 'note');
      if (!note[1] && last)
        edges.push({
          id: `note-link:${id.slice(5)}`,
          from: id,
          to: last,
          toHead: 'none',
          dash: true,
        });
      continue;
    }

    if (/^(?:goto|label)\b/i.test(t)) {
      once(
        w,
        'goto',
        'unsupported-feature',
        '"goto" and "label" are not followed: the flow continues on the next line.',
        line.span
      );
      continue;
    }

    invalid(w, line, 'activity');
  }
  for (const b of blocks)
    say(
      'unclosed-block',
      'info',
      `This ${b.kind === 'group' ? 'partition' : `"${b.kind}"`} is never closed; it was closed at the end of the diagram.`,
      b.line.span
    );

  /** Ends the innermost block when it is of `kind`, else warns. */
  function close(kind: Block['kind'], line: Line): Block | undefined {
    const b = blocks[blocks.length - 1];
    if (b?.kind !== kind) {
      say(
        'unexpected-end',
        'warning',
        `"${line.text}" closes no "${kind}"; it was skipped.`,
        line.span
      );
      return undefined;
    }
    return blocks.pop();
  }

  // Colours from skinparam, under each step's own.
  const skin: Record<string, NodeStyle> = {
    activity: skinStyle(w.skin, 'activity'),
    decision: skinStyle(w.skin, 'activitydiamond'),
    note: skinStyle(w.skin, 'note'),
  };
  for (const n of nodes) {
    const s = skin[roles.get(n.id) ?? ''];
    if (s && Object.keys(s).length) n.style = mergeStyles(s, n.style);
  }
  const laneSkin = skinStyle(w.skin, 'swimlane');
  const laneIds = new Set(lanes.values());
  if (Object.keys(laneSkin).length)
    for (const g of groups)
      if (laneIds.has(g.id)) g.style = mergeStyles(laneSkin, g.style);

  return {
    version: 1,
    kind: 'flowchart',
    nodes,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
