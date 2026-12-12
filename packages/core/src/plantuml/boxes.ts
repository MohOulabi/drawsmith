/**
 * PlantUML component, deployment and use case diagrams to a document:
 * elements are nodes in the nearest shape the catalogue has (a component,
 * a cube for a node, a cylinder for a database, an actor, an ellipse for a
 * use case), containers written with `{ }` are frames, and lines are
 * edges with their end marks.
 *
 * Ids: an element keeps its name, or the name after `as`; an element
 * written only as `[Name]`, `(Name)` or `:Name:` is named by what is
 * inside. A container keeps its name too, unless an element already has
 * it. Lines are `link:<n>`, notes `note:<n>` and the lines tying them
 * `note-link:<n>`, counted in source order.
 */
import type { Span } from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  ArrowHead,
  BuiltinShape,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  GroupStyle,
  NodeStyle,
} from '../model/types';
import type { Walk } from './common';
import { invalid, next, once, shared, until } from './common';
import { plainText, unquote } from './labels';
import { readingMark, readLink } from './links';
import type { Line } from './source';
import { sub } from './span';
import { mergeStyles, readInline, skinStyle } from './style';

/** Each element word's shape, and whether that shape is only near. */
const SHAPES: Record<string, [BuiltinShape, boolean]> = {
  component: ['component', false],
  interface: ['lollipop', false],
  port: ['rect', true],
  portin: ['rect', true],
  portout: ['rect', true],
  node: ['cube', false],
  artifact: ['document', true],
  cloud: ['cloud', false],
  database: ['cylinder', false],
  queue: ['queue', false],
  storage: ['stadium', true],
  folder: ['package', true],
  frame: ['rect', true],
  file: ['document', true],
  card: ['card', false],
  agent: ['rect', false],
  stack: ['multiDoc', true],
  rectangle: ['rect', false],
  hexagon: ['hexagon', false],
  package: ['package', false],
  label: ['text', false],
  circle: ['circle', false],
  action: ['rect', false],
  process: ['rect', false],
  boundary: ['boundary', false],
  control: ['control', false],
  entity: ['entityCircle', false],
  collections: ['multiDoc', true],
  usecase: ['ellipse', false],
  'business usecase': ['ellipse', true],
  actor: ['icon', false],
  'business actor': ['icon', true],
  person: ['icon', true],
};
const WORDS = Object.keys(SHAPES)
  .sort((a, b) => b.length - a.length)
  .map(k => k.replace(' ', '\\s+'))
  .join('|');

/** An element written inline: `[Name]`, `(Name)`, `:Name:`, `() Name`, or
 *  a name. */
const END =
  /\[[^\]]+\]|\((?!\))[^()]*\)|:[^:\s][^:]*:|\(\)\s*(?:"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*)|"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*/uy;
const DECL = new RegExp(
  `^(${WORDS})(/)?\\s+(\\[[^\\]]*\\]|\\([^()]*\\)|:[^:]+:|"[^"]*"|[\\p{L}\\p{N}_$][\\p{L}\\p{N}_$.]*)(?:\\s+as\\s+("[^"]*"|\\S+))?\\s*((?:<<[^>]*>>\\s*)*)(#[^\\s{\\[]+)?\\s*(\\{|\\[)?\\s*$`,
  'iu'
);
const NOTE_ON =
  /^note\s+(left|right|top|bottom)\s+of\s+(.+?)\s*(#\S+)?\s*(?::(.*))?$/i;
const NOTE_NAMED =
  /^note\s+"([^"]*)"\s+as\s+(\S+)\s*(#\S+)?$|^note\s+as\s+(\S+)\s*(#\S+)?$/i;

/** The name an inline end writes, without its brackets and quotes, and the
 *  kind its brackets say: `[Db]` a component, `()` an interface, `(Pay)` a
 *  use case, `:Clerk:` an actor. An empty name names nothing. */
function nameOf(raw: string): { name: string; kind?: string } {
  const inner = raw.trim();
  if (/^\[.*\]$/s.test(inner))
    return { name: unquote(inner.slice(1, -1)), kind: 'component' };
  if (/^\(\)/.test(inner))
    return { name: unquote(inner.slice(2).trim()), kind: 'interface' };
  if (/^\(.*\)$/s.test(inner))
    return { name: unquote(inner.slice(1, -1)), kind: 'usecase' };
  if (/^:.*:$/s.test(inner))
    return { name: unquote(inner.slice(1, -1)), kind: 'actor' };
  return { name: unquote(inner) };
}

/** How an end mark is drawn. */
function headOf(mark: string): { head: ArrowHead; near?: true } {
  switch (mark) {
    case '':
      return { head: 'none' };
    case '>':
    case '<':
      return { head: 'solid' };
    case '>>':
    case '<<':
      return { head: 'open' };
    case '|>':
    case '<|':
    case '^':
      return { head: 'triangle' };
    case '*':
      return { head: 'diamondFilled' };
    case 'o':
      return { head: 'diamond' };
    case 'x':
      return { head: 'cross' };
    case '0':
    case '()':
      return { head: 'circle', near: true };
    default:
      return { head: 'none', near: true };
  }
}

export function plantBoxesToDoc(
  w: Walk,
  type: 'component' | 'deployment' | 'usecase'
): DiagramDoc {
  const { say } = w;
  const nodes: DiagramNode[] = [];
  const byId = new Map<string, DiagramNode>();
  /** An element's id by the name it shows, for `[Long name]` written
   *  again after `[Long name] as L`. */
  const shownAs = new Map<string, string>();
  const kinds = new Map<string, string>();
  const groups: DiagramGroup[] = [];
  const groupIds = new Map<string, string>();
  const groupKinds = new Map<string, string>();
  const edges: DiagramEdge[] = [];
  const noteEdges: DiagramEdge[] = [];
  const named = new Map<string, { id: string; linked: boolean }>();
  const open: { group?: string; line: Line }[] = [];
  let links = 0;
  let notes = 0;

  const text = (raw: string, at: Span): string => plainText(say, raw, at);
  const parent = (): string | undefined => {
    for (let i = open.length - 1; i >= 0; i--) {
      const g = open[i]?.group;
      if (g !== undefined) return g;
    }
    return undefined;
  };

  /** The element an inline end names, made where it is first written. */
  const element = (
    raw: string,
    at: Span,
    word?: string,
    shown?: string,
    given?: string
  ): DiagramNode | string => {
    const named = nameOf(raw);
    const kind = word ?? named.kind;
    const inner = named.name;
    const id = given ?? shownAs.get(inner) ?? inner;
    if (!word) {
      const g = groupIds.get(id);
      if (g !== undefined && !byId.has(id)) return g;
    }
    let node = byId.get(id);
    if (!node) {
      const [shape, near] = SHAPES[kind ?? 'rectangle'] ?? ['rect', true];
      const words = shown ?? inner;
      node = {
        id: id.slice(0, LIMITS.idLength),
        label: text(words, at),
        shape,
      };
      if (shape === 'icon') node.icon = 'actor';
      if (kind === 'port' || kind === 'portin' || kind === 'portout') {
        node.w = 16;
        node.h = 16;
      }
      if (near)
        once(
          w,
          `shape-${kind}`,
          'approximate-shape',
          `${/^[aeiou]/i.test(kind ?? '') ? 'An' : 'A'} "${kind}" is drawn as the nearest shape the document has.`,
          at
        );
      const g = parent();
      if (g) node.group = g;
      nodes.push(node);
      byId.set(node.id, node);
      if (words !== node.id) shownAs.set(words, node.id);
      kinds.set(node.id, (kind ?? 'rectangle').replace(/\s+/g, ''));
    } else if (word && word !== kinds.get(id))
      say(
        'duplicate-id',
        'info',
        `"${id}" is declared again; the first declaration is kept.`,
        at
      );
    return node;
  };
  const idOf = (x: DiagramNode | string): string =>
    typeof x === 'string' ? x : x.id;

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    if (t === '}') {
      if (!open.pop())
        say(
          'unexpected-end',
          'warning',
          'This "}" closes nothing; it was skipped.',
          line.span
        );
      continue;
    }
    if (/^together\s*\{$/i.test(t)) {
      open.push({ line });
      continue;
    }

    const decl = DECL.exec(t);
    if (decl) {
      const [
        ,
        rawWord = '',
        business,
        rawName = '',
        alias,
        stereos = '',
        colour,
        opener,
      ] = decl;
      const word = rawWord.toLowerCase().replace(/\s+/g, ' ');
      const kindWord = business ? `business ${word}` : word;
      const strip = (x: string): string =>
        unquote(/^\[.*\]$|^\(.*\)$|^:.*:$/s.test(x) ? x.slice(1, -1) : x);
      // `usecase UC1 as "Pay online"`: the quoted text is the name shown.
      const swap = alias?.startsWith('"') && !rawName.startsWith('"');
      const id =
        alias === undefined
          ? strip(rawName)
          : swap
            ? strip(rawName)
            : unquote(alias);
      const shown =
        alias === undefined ? id : swap ? unquote(alias) : strip(rawName);
      const stereo = [...stereos.matchAll(/<<\s*([^>]*?)\s*>>/g)]
        .map(m => m[1])
        .find(Boolean);
      if (opener === '{') {
        // A container.
        let gid = id;
        if (byId.has(gid)) {
          say(
            'duplicate-id',
            'info',
            `"${id}" names an element already; the frame is "group:${id}".`,
            line.span
          );
          gid = `group:${id}`;
        }
        const g: DiagramGroup = {
          id: gid.slice(0, LIMITS.idLength),
          label: text(shown, line.span),
        };
        const p = parent();
        if (p) g.group = p;
        if (colour) {
          const s = readInline(colour, line.span, say, w.styled);
          if (Object.keys(s).length) g.style = s as GroupStyle;
        }
        if (stereo)
          once(
            w,
            'container-stereo',
            'unsupported-feature',
            'A container stereotype is not drawn; the container is.',
            line.span
          );
        if (!['rectangle', 'package', 'frame', 'folder', 'node'].includes(word))
          once(
            w,
            `container-${word}`,
            'approximate-shape',
            `A "${word}" holding other elements is drawn as a frame.`,
            line.span
          );
        groups.push(g);
        groupIds.set(id, g.id);
        groupKinds.set(g.id, word);
        open.push({ group: g.id, line });
        continue;
      }
      let words = shown;
      if (opener === '[') {
        words =
          until(w, /^\]$/, line, 'description')
            .map(l => l.text)
            .join('\n') || shown;
      }
      const node = element(
        rawName,
        sub(line, rawWord.length),
        kindWord,
        words,
        id
      );
      if (typeof node !== 'string') {
        if (stereo) node.stereotype = text(stereo, line.span);
        if (colour) {
          const s = readInline(colour, line.span, say, w.styled);
          if (Object.keys(s).length) node.style = s;
        }
      }
      continue;
    }

    const noteOn = NOTE_ON.exec(t);
    if (noteOn) {
      const words =
        noteOn[4] !== undefined
          ? noteOn[4].trim()
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      if (noteOn[3]) w.styled.note('the colour of a note', line.span);
      once(
        w,
        'note-side',
        'approximate-position',
        'A note is placed by layout beside what it is about, not on the side written.',
        line.span
      );
      const id = `note:${notes++}`;
      nodes.push({
        id,
        label: text(words, line.span),
        shape: 'note',
        ...(parent() ? { group: parent() as string } : {}),
      });
      const target = element(noteOn[2] as string, line.span);
      noteEdges.push({
        id: `note-link:${id.slice(5)}`,
        from: id,
        to: idOf(target),
        toHead: 'none',
        dash: true,
      });
      continue;
    }
    const noteNamed = NOTE_NAMED.exec(t);
    if (noteNamed) {
      const name = (noteNamed[2] ?? noteNamed[4]) as string;
      const words =
        noteNamed[1] !== undefined
          ? noteNamed[1]
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      const id = `note:${notes++}`;
      nodes.push({
        id,
        label: text(words, line.span),
        shape: 'note',
        ...(parent() ? { group: parent() as string } : {}),
      });
      named.set(name, { id, linked: false });
      continue;
    }

    const link = readLink(w, line, END);
    if (link) {
      if (!nameOf(link.from).name || !nameOf(link.to).name) {
        invalid(w, line, type === 'usecase' ? 'use case' : type);
        continue;
      }
      const noteA = named.get(link.from);
      const noteB = named.get(link.to);
      if (noteA || noteB) {
        const note = (noteA ?? noteB) as { id: string; linked: boolean };
        const other = noteA ? link.to : link.from;
        if (note.linked)
          say(
            'unsupported-feature',
            'warning',
            'A note is tied to one element; this second line from it was left out.',
            line.span
          );
        else {
          note.linked = true;
          noteEdges.push({
            id: `note-link:${note.id.slice(5)}`,
            from: note.id,
            to: idOf(element(other, noteA ? link.toSpan : link.fromSpan)),
            toHead: 'none',
            dash: true,
          });
        }
        continue;
      }
      const from = element(link.from, link.fromSpan);
      const to = element(link.to, link.toSpan);
      const left = headOf(link.left);
      const right = headOf(link.right);
      if (left.near || right.near)
        once(
          w,
          'box-head',
          'approximate-head',
          'An end mark the document has no head for is drawn as the nearest one.',
          line.span
        );
      const edge: DiagramEdge = {
        id: `link:${links++}`,
        from: idOf(from),
        to: idOf(to),
      };
      if (left.head !== 'none') edge.fromHead = left.head;
      edge.toHead = right.head;
      if (edge.toHead === 'solid') delete edge.toHead;
      if (link.dotted) edge.dash = true;
      if (link.style.hidden) edge.hidden = true;
      if (link.style.style) edge.style = link.style.style;
      if (link.fromCard)
        edge.fromLabel = text(link.fromCard.text, link.fromCard.span);
      if (link.toCard) edge.toLabel = text(link.toCard.text, link.toCard.span);
      if (link.label) {
        const m = readingMark(
          link.label.text.replace(/<<\s*([^>]*?)\s*>>/g, '«$1»')
        );
        if (m.mark)
          once(
            w,
            'reading-mark',
            'unsupported-feature',
            'The reading direction of a label ("<" or ">") is not drawn.',
            link.label.span
          );
        if (m.text) edge.label = text(m.text, link.label.span);
      }
      edges.push(edge);
      continue;
    }

    // An element on a line of its own: `[Database]`, `(Pay) as P`, `:Clerk:`,
    // `() Api`.
    const aliased =
      /^(\[[^\]]+\]|\((?!\))[^()]+\)|:[^:]+:|\(\)\s*(?:"[^"]*"|\S+))(?:\s+as\s+("[^"]*"|\S+))?\s*(#\S+)?$/.exec(
        t
      );
    if (
      aliased &&
      (aliased[2] !== undefined || nameOf(aliased[1] as string).name)
    ) {
      const node = element(
        aliased[1] as string,
        line.span,
        undefined,
        undefined,
        aliased[2] !== undefined ? unquote(aliased[2]) : undefined
      );
      if (aliased[3] && typeof node !== 'string') {
        const s = readInline(aliased[3], line.span, say, w.styled);
        if (Object.keys(s).length) node.style = s;
      }
      continue;
    }

    invalid(w, line, type === 'usecase' ? 'use case' : type);
  }
  for (const o of open)
    say(
      'unclosed-block',
      'info',
      'This container is never closed with "}"; it runs to the end of the diagram.',
      o.line.span
    );

  // Colours from skinparam, under each element's own.
  const skins = new Map<string, NodeStyle | undefined>();
  const skinOf = (kind: string): NodeStyle | undefined => {
    if (!skins.has(kind)) {
      const s = skinStyle(w.skin, kind);
      skins.set(kind, Object.keys(s).length ? s : undefined);
    }
    return skins.get(kind);
  };
  for (const n of nodes) {
    const kind = n.shape === 'note' ? 'note' : (kinds.get(n.id) ?? 'rectangle');
    const s = skinOf(kind);
    if (s) n.style = mergeStyles(s, n.style);
  }
  for (const g of groups) {
    const s = skinOf(groupKinds.get(g.id) ?? 'rectangle');
    if (s) g.style = mergeStyles(s as GroupStyle, g.style);
  }

  return {
    version: 1,
    nodes,
    edges: [...edges, ...noteEdges],
    ...(groups.length ? { groups } : {}),
  };
}
