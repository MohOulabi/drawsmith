/**
 * A PlantUML state diagram to a document. The lines are read into the
 * tree the Mermaid reader's state adapter takes, which makes states
 * rounded nodes, composite states groups, `[*]` one start and one end per
 * scope, choices diamonds, forks and joins bars and notes `note` nodes, so
 * a state machine reads the same whichever notation it came in. What only
 * PlantUML has is settled here: states named `<<start>>` and `<<end>>`,
 * history states, entry and exit points, `||` between regions, and
 * colours.
 *
 * Ids: a state keeps its name (the name after `as` when there is one);
 * `[*]` is `start:<scope>` or `end:<scope>`, transitions `link:<n>`, notes
 * `note:<n>`, as for Mermaid; a history state is `history:<scope>` or
 * `deep-history:<scope>`.
 */

import { stateToDoc } from '../mermaid/state';
import type { Warnings } from '../mermaid/warnings';
import type {
  Label,
  Span,
  StateDecl,
  StateDiagram,
  StateRef,
  StateStatement,
} from '../mermaid-parser';
import type { DiagramDoc, NodeStyle } from '../model/types';
import type { Walk } from './common';
import { invalid, NAME, next, once, shared, until } from './common';
import { toLabel, unquote } from './labels';
import { readLink } from './links';
import type { Line } from './source';
import { sub } from './span';
import { mergeStyles, readInline, skinStyle } from './style';

const END = /\[\*\]|\[H\*?\]|"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*/uy;
const DECL = new RegExp(
  `^state\\s+(${NAME})(?:\\s+as\\s+(${NAME}))?\\s*(<<[^>]*>>)?\\s*(#[^\\s{:]+)?\\s*(\\{)?\\s*(?::(.*))?$`,
  'iu'
);
const NOTE =
  /^note\s+(left|right|top|bottom)\s+of\s+(\S+?)\s*(#\S+)?\s*(?::(.*))?$/i;

interface Frame {
  body: StateStatement[];
  decl?: StateDecl;
  line: Line;
  /** The scope `[*]` and `[H]` name here, as the adapter names it. */
  scope: string;
  regions: number;
}

export function plantStateToDoc(w: Walk, warnings: Warnings): DiagramDoc {
  const { say } = w;
  const top: StateStatement[] = [];
  const frames: Frame[] = [
    { body: top, line: w.lines[0] as Line, scope: '', regions: 0 },
  ];
  const frame = (): Frame => frames[frames.length - 1] as Frame;
  const styles = new Map<string, NodeStyle>();
  /** States declared `<<start>>` or `<<end>>`, read as `[*]`. */
  const ends = new Map<string, 'start' | 'end'>();
  /** History states and entry and exit points: drawn as small circles. */
  const smalls = new Map<string, string>();
  const label = (raw: string, at: Span): Label => toLabel(say, raw, at);
  /** States whose name is already their first line. PlantUML draws a
   *  state's name as its title and each description under it; the
   *  adapter draws the first description as the title, so a state's
   *  name goes in first. */
  const titled = new Set<string>();
  const describe = (
    id: string,
    idSpan: Span,
    text: Label,
    span: Span
  ): void => {
    if (!titled.has(id)) {
      titled.add(id);
      frame().body.push({
        kind: 'description',
        id,
        idSpan,
        text: { text: id, quote: 'none', span: idSpan },
        classes: [],
        span,
      });
    }
    frame().body.push({
      kind: 'description',
      id,
      idSpan,
      text,
      classes: [],
      span,
    });
  };

  const refOf = (raw: string, at: Span, side: 'from' | 'to'): StateRef => {
    if (raw === '[*]')
      return { kind: side === 'from' ? 'start' : 'end', span: at };
    if (raw === '[H]' || raw === '[H*]') {
      const deep = raw === '[H*]';
      const id = `${deep ? 'deep-history' : 'history'}:${frame().scope}`;
      smalls.set(id, deep ? 'H*' : 'H');
      once(
        w,
        'history',
        'approximate-shape',
        'A history state is drawn as a small circle marked H; the document does not remember what it means.',
        at
      );
      return { kind: 'state', id, classes: [], span: at };
    }
    const id = unquote(raw);
    const end = ends.get(id);
    if (end) return { kind: end, span: at };
    return { kind: 'state', id, classes: [], span: at };
  };

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    if (t === '}') {
      if (frames.length > 1) {
        const f = frames.pop() as Frame;
        if (f.decl) f.decl.closed = true;
      } else
        say(
          'unexpected-end',
          'warning',
          'This "}" closes nothing; it was skipped.',
          line.span
        );
      continue;
    }
    if (t === '--' || t === '||') {
      const f = frame();
      if (!f.decl) {
        say(
          'invalid-line',
          'warning',
          `"${t}" divides a composite state into regions; outside one it was skipped.`,
          line.span
        );
        continue;
      }
      f.regions++;
      f.scope = `${f.decl.id}:${f.regions}`;
      f.body.push({ kind: 'divider', span: line.span });
      continue;
    }

    const decl = DECL.exec(t);
    if (decl) {
      const [, rawName = '', alias, stereo, colour, open, desc] = decl;
      const shown = unquote(rawName);
      const id = alias !== undefined ? unquote(alias) : shown;
      const at = t.indexOf(alias ?? rawName, 5);
      const idSpan = sub(line, at, at + (alias ?? rawName).length);
      const kind = stereo?.slice(2, -2).trim().toLowerCase();
      if (kind === 'start' || kind === 'end') {
        ends.set(id, kind);
        continue;
      }
      const st: StateDecl = {
        kind: 'state',
        id,
        idSpan,
        classes: [],
        closed: true,
        span: line.span,
        headerSpan: line.span,
      };
      if (shown !== id) {
        st.description = label(shown, sub(line, 6, 6 + rawName.length));
        titled.add(id);
      }
      if (kind === 'choice' || kind === 'fork' || kind === 'join')
        st.pseudo = kind;
      else if (kind) {
        if (
          /^(?:history\*?|entrypoint|exitpoint|inputpin|outputpin|expansioninput|expansionoutput)$/.test(
            kind
          )
        ) {
          smalls.set(
            id,
            kind.startsWith('history') ? (kind.endsWith('*') ? 'H*' : 'H') : ''
          );
          once(
            w,
            `pseudo-${kind}`,
            'approximate-shape',
            `A <<${kind}>> state is drawn as a small circle.`,
            line.span
          );
        } else
          once(
            w,
            'state-stereo',
            'unsupported-feature',
            'A state stereotype is not drawn; the state is.',
            line.span
          );
      }
      if (colour) styles.set(id, readInline(colour, line.span, say, w.styled));
      if (open) {
        st.body = [];
        st.closed = false;
        frame().body.push(st);
        frames.push({ body: st.body, decl: st, line, scope: id, regions: 0 });
      } else frame().body.push(st);
      if (desc?.trim())
        describe(id, idSpan, label(desc.trim(), line.span), line.span);
      continue;
    }

    const note = NOTE.exec(t);
    if (note) {
      const [, side = '', target = '', colour, inline] = note;
      const text =
        inline !== undefined
          ? inline.trim()
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      if (colour) w.styled.note('the colour of a note', line.span);
      const at = t.indexOf(target, 5);
      frame().body.push({
        kind: 'note',
        side: side.toLowerCase() === 'left' ? 'left' : 'right',
        id: unquote(target),
        idSpan: sub(line, at, at + target.length),
        text: label(text, line.span),
        closed: true,
        span: line.span,
      });
      continue;
    }
    if (/^note\s+(?:on\s+link|"|as\s)/i.test(t)) {
      if (!/:/.test(t) && !/"/.test(t))
        until(w, /^end\s*note\b|^endnote\b/i, line, 'note');
      say(
        'unsupported-feature',
        'warning',
        'A note on a line, or one standing alone, is not kept: a state note belongs to a state.',
        line.span
      );
      continue;
    }

    const link = readLink(w, line, END);
    if (link) {
      const reversed = link.left.startsWith('<') && !link.right;
      const [a, b] = reversed ? [link.to, link.from] : [link.from, link.to];
      const [as, bs] = reversed
        ? [link.toSpan, link.fromSpan]
        : [link.fromSpan, link.toSpan];
      if ((link.left && !reversed) || (link.right && link.right !== '>'))
        once(
          w,
          'state-head',
          'approximate-head',
          'A transition is drawn with an arrowhead at its target, whatever end marks it has.',
          line.span
        );
      frame().body.push({
        kind: 'transition',
        from: refOf(a, as, 'from'),
        to: refOf(b, bs, 'to'),
        ...(link.label?.text
          ? { label: label(link.label.text, link.label.span) }
          : {}),
        span: line.span,
      });
      if (link.style.style || link.style.dash)
        w.styled.note('the colour or dashes of a transition', line.span);
      continue;
    }

    const desc = /^("[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*)\s*:\s*(.*)$/u.exec(
      t
    );
    if (desc) {
      describe(
        unquote(desc[1] as string),
        sub(line, 0, (desc[1] as string).length),
        label(
          (desc[2] as string).trim(),
          sub(line, t.indexOf(desc[2] as string))
        ),
        line.span
      );
      continue;
    }
    const bare = /^("[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*)$/u.exec(t);
    if (bare && !/^(?:end|else|endif)$/i.test(t)) {
      frame().body.push({
        kind: 'description',
        id: unquote(bare[1] as string),
        idSpan: line.span,
        classes: [],
        span: line.span,
      });
      continue;
    }

    invalid(w, line, 'state');
  }
  for (const f of frames.slice(1))
    say(
      'unclosed-block',
      'info',
      `The state "${f.decl?.id}" is never closed with "}"; it runs to the end of the diagram.`,
      f.line.span
    );

  const tree: StateDiagram = {
    type: 'state',
    keyword: 'state',
    headerSpan: w.lines[0]?.span ?? line0,
    fenced: false,
    directives: [],
    warnings: [],
    body: top,
  };
  const doc = stateToDoc(tree, warnings);
  const stateSkin = skinStyle(w.skin, 'state');
  const noteSkin = skinStyle(w.skin, 'note');
  const hasSkin = Object.keys(stateSkin).length > 0;
  for (const n of doc.nodes) {
    const small = smalls.get(n.id);
    if (small !== undefined) {
      n.shape = 'circle';
      n.label = small;
      n.w = 40;
      n.h = 40;
      delete n.compartments;
    }
    if (n.shape === 'note') {
      if (Object.keys(noteSkin).length)
        n.style = mergeStyles(n.style, noteSkin);
      continue;
    }
    if (n.shape !== 'round') continue;
    const s = mergeStyles(hasSkin ? stateSkin : undefined, styles.get(n.id));
    if (s) n.style = mergeStyles(n.style, s);
  }
  for (const g of doc.groups ?? []) {
    const s = mergeStyles(hasSkin ? stateSkin : undefined, styles.get(g.id));
    if (s) g.style = mergeStyles(g.style, s);
  }
  return doc;
}

const line0: Span = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
