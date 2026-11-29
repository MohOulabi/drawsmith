/**
 * A PlantUML class diagram to a document. The lines are read into the
 * tree the Mermaid reader's class adapter takes, which makes each class a
 * node with its members in compartments (fields, then methods) and its
 * kind as the stereotype, each relation an edge with UML ends, each
 * package a group and each note a `note` node tied to its class. What only
 * PlantUML has is settled here: the kind words (`abstract class`,
 * `interface`, `enum`), `extends` and `implements`, the `{static}` and
 * `{abstract}` marks, named notes linked to a class, more end marks, and
 * colours.
 *
 * Ids: a class keeps its name (the name after `as` when there is one), a
 * package its name; relations are `link:<n>`, notes `note:<n>` and the
 * lines tying them `note-link:<n>`, as for Mermaid.
 */

import { classToDoc } from '../mermaid/class';
import type { Warnings } from '../mermaid/warnings';
import type {
  ClassDecl,
  ClassDiagram,
  ClassEnd,
  ClassNamespace,
  ClassNote,
  ClassRef,
  ClassRelation,
  ClassStatement,
  Label,
  Span,
} from '../mermaid-parser';
import type {
  ArrowHead,
  DiagramDoc,
  GroupStyle,
  NodeStyle,
} from '../model/types';
import type { Walk } from './common';
import { invalid, NAME, next, once, shared, until } from './common';
import { toLabel, unquote } from './labels';
import { readingMark, readLink } from './links';
import type { Line } from './source';
import { sub } from './span';
import type { LinkStyle } from './style';
import { mergeStyles, readInline, skinStyle } from './style';

const KIND =
  'abstract\\s+class|abstract|class|interface|enum|annotation|struct|exception|protocol|record|metaclass|stereotype|dataclass|circle|diamond|entity';
/** `<T>` or `<K, List<V>>` after a class name, never a `<<stereotype>>`. */
const GENERIC = '<(?!<)([^<>]*(?:<[^<>]*>[^<>]*)*)>';
const DECL = new RegExp(
  `^(${KIND})\\s+(${NAME})(?:\\s*${GENERIC})?(?:\\s+as\\s+(${NAME}))?(?:\\s*${GENERIC})?((?:\\s*<<[^>]*>>)*)\\s*(#[^\\s{]+)?\\s*(?:extends\\s+([^{]+?))?\\s*(?:implements\\s+([^{]+?))?\\s*(\\{.*)?$`,
  'iu'
);
/** A class name as a relation end, with its generic part. */
const END = /"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*(?:<[^<>\s]*>)?/uy;
const PACKAGE =
  /^(package|namespace|together)\b\s*((?:"[^"]*"|[^\s{#<]+))?(?:\s+as\s+(\S+))?\s*((?:<<[^>]*>>\s*)*)(#\S+)?\s*\{\s*$/i;
const NOTE_ON =
  /^note\s+(left|right|top|bottom)\s+of\s+(\S+?)\s*(#\S+)?\s*(?::(.*))?$/i;
const NOTE_NAMED =
  /^note\s+"([^"]*)"\s+as\s+(\S+)\s*(#\S+)?$|^note\s+as\s+(\S+)\s*(#\S+)?$/i;
const NOTE_LINK =
  /^note\s+(?:(left|right|top|bottom)\s+)?on\s+link\s*(#\S+)?\s*(?::(.*))?$/i;

/** The stereotype each kind word gives. */
const KIND_STEREO: Record<string, string> = {
  interface: 'interface',
  abstract: 'abstract',
  'abstract class': 'abstract',
  enum: 'enumeration',
  annotation: 'annotation',
  struct: 'struct',
  exception: 'exception',
  protocol: 'protocol',
  record: 'record',
  metaclass: 'metaclass',
  stereotype: 'stereotype',
  dataclass: 'dataclass',
  entity: 'entity',
};

/** PlantUML's end marks as the Mermaid tree names them, and the head the
 *  document draws for the marks the tree has no name for. */
function endOf(mark: string): { end: ClassEnd; head?: ArrowHead; near?: true } {
  switch (mark) {
    case '':
      return { end: 'none' };
    case '<|':
    case '|>':
      return { end: 'inheritance' };
    case '^':
      return { end: 'none', head: 'triangle' };
    case '*':
      return { end: 'composition' };
    case 'o':
      return { end: 'aggregation' };
    case '<':
    case '>':
    case '<<':
    case '>>':
      return { end: 'association' };
    case 'x':
      return { end: 'none', head: 'cross' };
    case '+':
      return { end: 'none', head: 'circle', near: true };
    case '0':
    case '()':
      return { end: 'none', head: 'circle', near: true };
    default:
      return { end: 'none', head: 'none', near: true };
  }
}

interface Frame {
  body: ClassStatement[];
  /** The package's `}` closes this frame; a `together` block's too. */
  line: Line;
}

export function plantClassToDoc(w: Walk, warnings: Warnings): DiagramDoc {
  const { say } = w;
  const top: ClassStatement[] = [];
  const frames: Frame[] = [];
  const body = (): ClassStatement[] => frames[frames.length - 1]?.body ?? top;
  const styles = new Map<string, NodeStyle>();
  const groupStyles = new Map<string, GroupStyle>();
  const groupLabels = new Map<string, string>();
  const shapes = new Map<string, 'circle' | 'diamond'>();
  /** Relations counted as the adapter counts them, with the heads to put
   *  in place of the tree's. */
  let relations = 0;
  const heads = new Map<number, { from?: ArrowHead; to?: ArrowHead }>();
  const edgeStyles = new Map<number, LinkStyle>();
  const named = new Map<string, ClassNote & { linked: boolean }>();
  let lastRelation: { from: ClassRef; to: ClassRef } | undefined;

  const label = (raw: string, at: Span): Label => toLabel(say, raw, at);
  const ref = (raw: string, at: Span): ClassRef => {
    const m = /^(.*?)<(.*)>$/.exec(raw);
    const id = unquote(m && !raw.startsWith('"') ? (m[1] as string) : raw);
    return {
      id,
      ...(m && !raw.startsWith('"') ? { generic: m[2] as string } : {}),
      span: at,
    };
  };

  const members = (lines: Line[]): Label[] => {
    const out: Label[] = [];
    for (const l of lines) {
      let t = l.text;
      if (/^(?:--|\.\.|==|__)(?:.*(?:--|\.\.|==|__))?$/.test(t)) {
        once(
          w,
          'separator',
          'unsupported-feature',
          'A separator line in a class is not kept: a class shows its fields, then its methods.',
          l.span
        );
        continue;
      }
      if (/\{(?:static|classifier|abstract|field|method)\}/i.test(t)) {
        t = t.replace(
          /\{(?:static|classifier|abstract|field|method)\}\s*/gi,
          ''
        );
        once(
          w,
          'member-marks',
          'unsupported-feature',
          'The {static} and {abstract} marks are not kept: a member row has no underline or italics.',
          l.span
        );
      }
      if (t) out.push(label(t, l.span));
    }
    return out;
  };

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    if (t === '}') {
      if (!frames.pop())
        say(
          'unexpected-end',
          'warning',
          'This "}" closes nothing; it was skipped.',
          line.span
        );
      continue;
    }

    const pkg = PACKAGE.exec(t);
    if (pkg) {
      const word = (pkg[1] as string).toLowerCase();
      if (word === 'together') {
        const frame: Frame = { body: body(), line };
        frames.push(frame);
        continue;
      }
      const name = unquote(pkg[2] ?? `package:${line.span.line}`);
      const id = pkg[3] ?? name;
      const ns: ClassNamespace = {
        kind: 'namespace',
        id,
        body: [],
        closed: false,
        span: line.span,
        headerSpan: line.span,
      };
      if (name !== id) groupLabels.set(id, name);
      if (pkg[4])
        once(
          w,
          'package-stereo',
          'unsupported-feature',
          'A package stereotype is not drawn; the package is.',
          line.span
        );
      if (pkg[5]) {
        const s = readInline(pkg[5], line.span, say, w.styled);
        if (Object.keys(s).length) groupStyles.set(id, s as GroupStyle);
      }
      body().push(ns);
      frames.push({ body: ns.body, line });
      continue;
    }

    const decl = DECL.exec(t);
    if (decl) {
      readDecl(line, decl);
      continue;
    }

    const noteOn = NOTE_ON.exec(t);
    if (noteOn) {
      const text =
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
        'A note is placed by layout beside its class, not on the side written.',
        line.span
      );
      const target = noteOn[2] as string;
      body().push({
        kind: 'note',
        for: ref(
          target,
          sub(line, t.indexOf(target), t.indexOf(target) + target.length)
        ),
        text: label(text, line.span),
        span: line.span,
      });
      continue;
    }

    const noteNamed = NOTE_NAMED.exec(t);
    if (noteNamed) {
      const name = (noteNamed[2] ?? noteNamed[4]) as string;
      const text =
        noteNamed[1] !== undefined
          ? noteNamed[1]
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      if (noteNamed[3] ?? noteNamed[5])
        w.styled.note('the colour of a note', line.span);
      const note: ClassNote & { linked: boolean } = {
        kind: 'note',
        text: label(text, line.span),
        span: line.span,
        linked: false,
      };
      named.set(name, note);
      body().push(note);
      continue;
    }

    const noteLink = NOTE_LINK.exec(t);
    if (noteLink) {
      const text =
        noteLink[3] !== undefined
          ? noteLink[3].trim()
          : until(w, /^end\s*note\b|^endnote\b/i, line, 'note')
              .map(l => l.text)
              .join('\n');
      const note: ClassNote = {
        kind: 'note',
        text: label(text, line.span),
        span: line.span,
      };
      if (lastRelation) note.for = lastRelation.from;
      once(
        w,
        'note-on-link',
        'approximate-position',
        'A note on a line is tied to the class the line starts from.',
        line.span
      );
      body().push(note);
      continue;
    }

    const link = readLink(w, line, END);
    if (link) {
      const fromRef = ref(link.from, link.fromSpan);
      const toRef = ref(link.to, link.toSpan);
      // A line to a named note ties the note to the class.
      const noteFrom = named.get(fromRef.id);
      const noteTo = named.get(toRef.id);
      if (noteFrom || noteTo) {
        const note = (noteFrom ?? noteTo) as ClassNote & { linked: boolean };
        const other = noteFrom ? toRef : fromRef;
        if (note.linked)
          say(
            'unsupported-feature',
            'warning',
            'A note is tied to one element; this second line from it was left out.',
            line.span
          );
        else {
          note.for = other;
          note.linked = true;
        }
        continue;
      }
      const left = endOf(link.left);
      const right = endOf(link.right);
      if (left.near || right.near)
        once(
          w,
          'class-head',
          'approximate-head',
          'An end mark the document has no head for is drawn as the nearest one.',
          line.span
        );
      const rel: ClassRelation = {
        kind: 'relation',
        from: fromRef,
        to: toRef,
        fromEnd: left.end,
        toEnd: right.end,
        dotted: link.dotted,
        arrow: link.arrow,
        span: line.span,
      };
      if (link.fromCard)
        rel.fromCard = label(link.fromCard.text, link.fromCard.span);
      if (link.toCard) rel.toCard = label(link.toCard.text, link.toCard.span);
      if (link.label) {
        const m = readingMark(link.label.text);
        if (m.mark)
          once(
            w,
            'reading-mark',
            'unsupported-feature',
            'The reading direction of a label ("<" or ">") is not drawn.',
            link.label.span
          );
        if (m.text) rel.label = label(m.text, link.label.span);
      }
      if (left.head || right.head)
        heads.set(relations, {
          ...(left.head ? { from: left.head } : {}),
          ...(right.head ? { to: right.head } : {}),
        });
      edgeStyles.set(relations, link.style);
      relations++;
      lastRelation = { from: fromRef, to: toRef };
      body().push(rel);
      continue;
    }

    const member = /^(".*?"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*)\s*:\s*(.+)$/u.exec(
      t
    );
    if (member) {
      const r = ref(
        member[1] as string,
        sub(line, 0, (member[1] as string).length)
      );
      const m = members([
        {
          text: member[2] as string,
          span: sub(line, t.indexOf(member[2] as string)),
        },
      ]);
      for (const one of m)
        body().push({ kind: 'member', ref: r, member: one, span: line.span });
      continue;
    }

    invalid(w, line, 'class');
  }
  for (const f of frames)
    say(
      'unclosed-block',
      'info',
      'This block is never closed with "}"; it runs to the end of the diagram.',
      f.line.span
    );

  function readDecl(line: Line, m: RegExpExecArray): void {
    const t = line.text;
    const [
      ,
      rawKind = '',
      rawName = '',
      before,
      alias,
      after,
      stereos = '',
      colour,
      ext,
      impl,
      rest,
    ] = m;
    const generic = before ?? after;
    const kind = rawKind.toLowerCase().replace(/\s+/g, ' ');
    const nameAt = t.indexOf(rawName, rawKind.length);
    const nameSpan = sub(line, nameAt, nameAt + rawName.length);
    const shown = unquote(rawName);
    const id = alias !== undefined ? unquote(alias) : shown;
    const r: ClassRef = {
      id,
      ...(generic !== undefined ? { generic } : {}),
      span: nameSpan,
    };
    const annotations: Label[] = [];
    const stereo = KIND_STEREO[kind];
    if (stereo)
      annotations.push({ text: stereo, quote: 'none', span: line.span });
    for (const s of stereos.matchAll(/<<\s*(?:\([^)]*\)\s*)?([^>]*?)\s*>>/g))
      if (s[1]) annotations.push(label(s[1], line.span));
    const decl: ClassDecl = {
      kind: 'class',
      ref: r,
      classes: [],
      annotations,
      members: [],
      body: false,
      closed: true,
      span: line.span,
    };
    if (alias !== undefined && shown !== id)
      decl.label = label(
        `${shown}${generic !== undefined ? `<${generic}>` : ''}`,
        nameSpan
      );
    if (kind === 'circle' || kind === 'diamond') shapes.set(id, kind);
    if (colour) styles.set(id, readInline(colour, line.span, say, w.styled));
    if (rest !== undefined) {
      const inline = /^\{(.*)\}\s*$/.exec(rest);
      if (inline) {
        const parts = (inline[1] as string)
          .split(/\s*;\s*|\s{2,}/)
          .filter(Boolean);
        decl.members = members(parts.map(text => ({ text, span: line.span })));
      } else if (rest.trim() === '{') {
        decl.members = members(until(w, /^\}\s*$/, line, 'class body'));
      } else invalid(w, line, 'class');
    }
    body().push(decl);
    for (const [names, dotted] of [
      [ext, false],
      [impl, true],
    ] as const)
      for (const parent of (names ?? '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)) {
        const at = sub(
          line,
          t.indexOf(parent),
          t.indexOf(parent) + parent.length
        );
        body().push({
          kind: 'relation',
          from: r,
          to: ref(parent, at),
          fromEnd: 'none',
          toEnd: 'inheritance',
          dotted,
          arrow: dotted ? '..|>' : '--|>',
          span: line.span,
        });
        relations++;
      }
  }

  const tree: ClassDiagram = {
    type: 'class',
    keyword: 'class',
    headerSpan: w.lines[0]?.span ?? line0,
    fenced: false,
    directives: [],
    warnings: [],
    body: top,
  };
  const doc = classToDoc(tree, warnings);

  const classSkin = skinStyle(w.skin, 'class');
  const noteSkin = skinStyle(w.skin, 'note');
  for (const node of doc.nodes) {
    if (node.shape === 'note') {
      if (Object.keys(noteSkin).length)
        node.style = mergeStyles(node.style, noteSkin);
      continue;
    }
    const shape = shapes.get(node.id);
    if (shape) {
      node.shape = shape;
      delete node.stereotype;
    }
    const style = mergeStyles(
      Object.keys(classSkin).length ? classSkin : undefined,
      styles.get(node.id)
    );
    if (style) node.style = mergeStyles(node.style, style);
  }
  const packageSkin = skinStyle(w.skin, 'package');
  for (const g of doc.groups ?? []) {
    const text = groupLabels.get(g.id);
    if (text !== undefined) g.label = text;
    const style = mergeStyles(
      Object.keys(packageSkin).length ? (packageSkin as GroupStyle) : undefined,
      groupStyles.get(g.id)
    );
    if (style) g.style = mergeStyles(g.style, style);
  }
  for (const edge of doc.edges) {
    const n = /^link:(\d+)$/.exec(edge.id);
    if (!n) continue;
    const i = Number(n[1]);
    const h = heads.get(i);
    if (h?.from !== undefined) {
      if (h.from === 'none') delete edge.fromHead;
      else edge.fromHead = h.from;
    }
    if (h?.to !== undefined) edge.toHead = h.to;
    const s = edgeStyles.get(i);
    if (s?.hidden) edge.hidden = true;
    if (s?.style) edge.style = s.style;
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
