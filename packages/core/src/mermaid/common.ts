/**
 * What the class, ER and state adapters share: plain label text with its
 * warnings, document ids, the notes every diagram may need (front matter,
 * directives, accessibility text, `direction`), and styles from `classDef`,
 * `class`, `:::` and `style`.
 */
import type {
  DiagramBase,
  FlowClassDef,
  FlowStyle,
  Label,
  ParseWarningCode,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type { GroupStyle, NodeStyle } from '../model/types';
import { hostShapeOf } from './host-class';
import { fitId } from './ids';
import { labelText } from './labels';
import type { ReadStyle, StyleTarget } from './styles';
import { readStyle } from './styles';
import type { ImportWarningCode, Warnings } from './warnings';
import { addWarning } from './warnings';

/** Adds one warning. */
export type Say = (
  code: ImportWarningCode | ParseWarningCode,
  severity: 'warning' | 'info',
  message: string,
  at: Span
) => void;

export function sayer(w: Warnings): Say {
  return (code, severity, message, at) =>
    addWarning(w, code, severity, message, at);
}

/** The plain text of a label, with a warning for each thing changed. */
export function plain(say: Say, label: Label): string {
  const t = labelText(label);
  if (t.formatting)
    say(
      'formatting-dropped',
      'info',
      'Formatting was taken out of the text; it is plain text.',
      label.span
    );
  if (t.unknownEntity)
    say(
      'unknown-entity',
      'info',
      `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
      label.span
    );
  if (t.truncated)
    say(
      'truncated',
      'warning',
      `The text was cut to ${LIMITS.textLength} characters.`,
      label.span
    );
  return t.text;
}

/**
 * Document ids for Mermaid ids. They are kept verbatim; the only Mermaid
 * ids that can hold a `:` are quoted or backtick names, and those are
 * wrapped in quotes so that no Mermaid id can ever equal an id the adapter
 * makes up (those all hold a `:` and never start with a quote). With
 * `wrap` false, ids are taken as they are: for a type whose ids never hold
 * a `:`, so that made-up ids pass through too. An id too long for the
 * document is fitted, with one warning.
 */
export function idMaker(
  say: Say,
  wrap = true
): (id: string, at: Span) => string {
  const warned = new Set<string>();
  return (id, at) => {
    const safe = wrap && id.includes(':') ? `"${id}"` : id;
    const f = fitId(safe);
    if (f !== safe && !warned.has(id)) {
      warned.add(id);
      say(
        'renamed-id',
        'warning',
        `An id longer than ${LIMITS.idLength} characters was shortened to "${f.slice(0, 24)}...".`,
        at
      );
    }
    return f;
  };
}

/** Notes for what the document has no place for in every diagram: front
 *  matter and `%%{ }%%` directives. */
export function configNotes(say: Say, d: DiagramBase): void {
  const fm = d.frontMatter;
  if (fm) {
    const other = fm.raw
      .split('\n')
      .some(l => l.trim() && !/^title\s*:/.test(l.trim()));
    say(
      'ignored-config',
      'info',
      [
        fm.title ? `The title "${fm.title}" is not drawn.` : '',
        other ? 'Front matter settings are not applied.' : '',
      ]
        .filter(Boolean)
        .join(' ') || 'The front matter was skipped.',
      fm.span
    );
  }
  for (const dir of d.directives)
    say(
      'ignored-config',
      'info',
      'The "%%{ }%%" directive was skipped; its settings are not applied.',
      dir
    );
}

/** The note for `accTitle` and `accDescr` text. */
export function accNote(say: Say, kind: string, at: Span): void {
  say(
    'unsupported-feature',
    'info',
    `"${kind}" text is not kept: the document has no place for it.`,
    at
  );
}

/** Styles from `classDef`, class assignments and `style` statements. */
export interface StyleSheet {
  def(st: FlowClassDef): void;
  assign(id: string, cls: string, at: Span): void;
  style(st: FlowStyle): void;
  /** The style of `id`: the `default` class for nodes, then its classes,
   *  then its `style` statements, later values winning. */
  of(id: string, target: StyleTarget): NodeStyle & GroupStyle;
  /** The host's shape a class of `id` carries (see `host-class.ts`), the
   *  last one when several do, or undefined. */
  shape(id: string): `custom:${string}` | undefined;
  /** Warns about class and style statements that name nothing in the
   *  diagram. */
  check(known: (id: string) => boolean): void;
}

export function styleSheet(say: Say): StyleSheet {
  const defs = new Map<string, { styles: string[]; span: Span }>();
  const assigns: { id: string; cls: string; span: Span }[] = [];
  const styles: FlowStyle[] = [];
  /** Both lists by id, built on first use, so styling n elements costs
   *  n lookups rather than n scans. */
  let byId: Map<string, (FlowStyle | (typeof assigns)[number])[]> | undefined;
  const read = new Map<string, ReadStyle>();
  /** The host's shape each id's classes carry, built on first use. */
  let hosts: Map<string, `custom:${string}`> | undefined;
  const warnedClasses = new Set<string>();
  const report = (r: ReadStyle, target: StyleTarget, at: Span): void => {
    if (r.unsupported.length)
      say(
        'unsupported-style',
        'warning',
        `Not kept on a ${target}: ${r.unsupported.join(', ')}.`,
        at
      );
    if (r.invalid.length)
      say(
        'invalid-value',
        'warning',
        `Could not read: ${r.invalid.join(', ')}.`,
        at
      );
  };
  const ofClass = (
    cls: string,
    target: StyleTarget,
    at: Span
  ): ReadStyle | undefined => {
    const def = defs.get(cls);
    if (!def) {
      // A host's shape, which `shape` gives, not a style.
      if (hostShapeOf(cls) !== undefined) return undefined;
      if (!warnedClasses.has(cls)) {
        warnedClasses.add(cls);
        say(
          'unknown-class',
          'warning',
          `Class "${cls}" is never defined with classDef.`,
          at
        );
      }
      return undefined;
    }
    const key = `${target} ${cls}`;
    let r = read.get(key);
    if (!r) {
      r = readStyle(def.styles, target);
      read.set(key, r);
      report(r, target, def.span);
    }
    return r;
  };
  return {
    def(st) {
      for (const name of st.names) {
        const def = defs.get(name);
        if (def) def.styles.push(...st.styles);
        else defs.set(name, { styles: [...st.styles], span: st.span });
      }
    },
    assign(id, cls, at) {
      assigns.push({ id, cls, span: at });
    },
    style(st) {
      styles.push(st);
    },
    of(id, target) {
      const out: NodeStyle & GroupStyle = {};
      const dflt = defs.get('default');
      if (target === 'node' && dflt)
        Object.assign(out, ofClass('default', target, dflt.span)?.style);
      if (!byId) {
        byId = new Map();
        for (const x of [...assigns, ...styles]) {
          const list = byId.get(x.id) ?? [];
          list.push(x);
          byId.set(x.id, list);
        }
      }
      for (const x of byId.get(id) ?? []) {
        if ('cls' in x) {
          Object.assign(out, ofClass(x.cls, target, x.span)?.style);
          continue;
        }
        const r = readStyle(x.styles, target);
        report(r, target, x.span);
        Object.assign(out, r.style);
      }
      return out;
    },
    shape(id) {
      if (!hosts) {
        hosts = new Map();
        for (const a of assigns) {
          const host = defs.has(a.cls) ? undefined : hostShapeOf(a.cls);
          if (host !== undefined) hosts.set(a.id, host as `custom:${string}`);
        }
      }
      return hosts.get(id);
    },
    check(known) {
      for (const a of assigns)
        if (!known(a.id))
          say(
            'unknown-target',
            'warning',
            `"class" names "${a.id}", which is not in the diagram.`,
            a.span
          );
      for (const s of styles)
        if (!known(s.id))
          say(
            'unknown-target',
            'warning',
            `"style" names "${s.id}", which is not in the diagram.`,
            s.span
          );
    },
  };
}

/** Sets `style` on `item` when it has any property. */
export function withStyle<T extends { style?: S }, S extends object>(
  item: T,
  style: S
): T {
  if (Object.keys(style).length) item.style = style;
  return item;
}
