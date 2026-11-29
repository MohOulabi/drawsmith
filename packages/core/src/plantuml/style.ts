/**
 * Colours and styling: PlantUML colours (`#LightBlue`, `#a0c4ff`,
 * `LightBlue`), the inline colours written after an element
 * (`#pink;line:red;text:navy`), and `skinparam` settings, of which the
 * fills, outlines and text colours of the elements a diagram draws are
 * read. Everything else in styling is said once for each kind of thing.
 */

import { cssColor } from '../mermaid/colors';
import type { Span } from '../mermaid-parser';
import type { EdgeStyle, HexColor, NodeStyle } from '../model/types';
import type { Line } from './source';
import type { Say } from './warnings';

/** A PlantUML colour as a hex colour, or null. A gradient
 *  (`#red-white`) is read as its first colour, with `approximate` set. */
export function plantColor(
  raw: string
): { color: HexColor; approximate: boolean } | null {
  let s = raw.trim().replace(/^#/, '');
  let approximate = false;
  const grad = /^([^-|/\\]+)[-|/\\]/.exec(s);
  if (grad) {
    s = grad[1] as string;
    approximate = true;
  }
  if (/^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s))
    return { color: `#${s.toLowerCase()}`, approximate };
  const named = /^[a-z]+$/i.test(s) ? cssColor(s.toLowerCase()) : null;
  return named ? { color: named, approximate } : null;
}

/** A node's colours from an inline colour spec. */
export interface InlineStyle {
  style: NodeStyle;
}

/**
 * Reads an inline colour spec, `#fill`, `#fill;line:red;text:blue` or
 * `#back:pink;line.dashed`, as written after an element. A bad colour is a
 * warning; a line style or thickness one note for its kind.
 */
export function readInline(
  spec: string,
  at: Span,
  say: Say,
  styled: StyleNotes
): NodeStyle {
  const style: NodeStyle = {};
  const parts = spec.replace(/^#/, '').split(';').filter(Boolean);
  parts.forEach((part, i) => {
    const m = /^(back|line|text)\s*[:#]\s*#?(.+)$/i.exec(part.trim());
    const key = m ? (m[1] as string).toLowerCase() : i === 0 ? 'back' : '';
    const value = m ? (m[2] as string) : part;
    if (!key || /^line\.|^line:(?:dashed|dotted|bold)/i.test(part.trim())) {
      styled.note('line style', at);
      return;
    }
    const c = plantColor(value);
    if (!c) {
      say(
        'invalid-value',
        'warning',
        `"${value.slice(0, 40)}" is not a colour this reader knows.`,
        at
      );
      return;
    }
    if (c.approximate) styled.note('gradient', at);
    if (key === 'back') style.fill = c.color;
    else if (key === 'line') style.color = c.color;
    else style.textColor = c.color;
  });
  return style;
}

/** An edge's colour from `-[#red]->`, `-[#red,dashed]->` or
 *  `-[hidden]->`. */
export interface LinkStyle {
  style?: EdgeStyle;
  dash?: boolean;
  hidden?: boolean;
}

/** Reads what is between the brackets of a line's body. */
export function readLinkStyle(
  spec: string,
  at: Span,
  say: Say,
  styled: StyleNotes
): LinkStyle {
  const out: LinkStyle = {};
  for (const raw of spec.split(/[,;]/)) {
    const part = raw.trim();
    if (!part) continue;
    const lower = part.toLowerCase();
    if (lower === 'dashed' || lower === 'dotted') out.dash = true;
    else if (lower === 'hidden') out.hidden = true;
    else if (lower === 'bold' || /^thickness=/.test(lower) || lower === 'plain')
      styled.note('line thickness', at);
    else if (part.startsWith('#')) {
      const c = plantColor(part);
      if (c) out.style = { color: c.color };
      else
        say(
          'invalid-value',
          'warning',
          `"${part.slice(0, 40)}" is not a colour this reader knows.`,
          at
        );
    } else styled.note('line style', at);
  }
  return out;
}

/** One note for each kind of styling not read, where it first appears. */
export interface StyleNotes {
  note(kind: string, at: Span): void;
}

export function styleNotes(say: Say): StyleNotes {
  const said = new Set<string>();
  return {
    note(kind, at) {
      if (said.has(kind)) return;
      said.add(kind);
      say(
        'unsupported-style',
        'info',
        `Styling of this kind (${kind}) is not kept: the document has no place for it. Later uses are not reported.`,
        at
      );
    },
  };
}

/** The `skinparam` settings of a diagram, by lower-cased name. */
export interface Skin {
  /** The setting's value and where it was written. */
  get(name: string): { value: string; span: Span } | undefined;
  /** A colour setting read for an element, marked as used. */
  color(name: string): HexColor | undefined;
  /** Says, once, which settings nothing read. */
  finish(): void;
}

/**
 * Takes `skinparam` lines and blocks out of a diagram's lines, and
 * `<style>` blocks, which are one note. What is left is returned for the
 * diagram's own reader.
 */
export function takeSkin(
  lines: Line[],
  say: Say,
  styled: StyleNotes
): { rest: Line[]; skin: Skin } {
  const settings = new Map<string, { value: string; span: Span }>();
  const rest: Line[] = [];
  let block: string | undefined;
  let styleBlock = false;
  for (const line of lines) {
    const t = line.text;
    if (styleBlock) {
      if (/^<\/style>/i.test(t)) styleBlock = false;
      continue;
    }
    if (/^<style>/i.test(t)) {
      styled.note('a <style> block', line.span);
      styleBlock = !/<\/style>\s*$/i.test(t);
      continue;
    }
    if (block !== undefined) {
      if (t === '}') {
        block = undefined;
        continue;
      }
      const m = /^([A-Za-z][\w.]*)\s+(.+)$/.exec(t);
      if (m)
        settings.set(`${block}${(m[1] as string).toLowerCase()}`, {
          value: (m[2] as string).trim(),
          span: line.span,
        });
      continue;
    }
    const m = /^skinparam\s+([A-Za-z][\w.]*)(<<[^>]*>>)?\s*(.*)$/i.exec(t);
    if (!m) {
      rest.push(line);
      continue;
    }
    const name = (m[1] as string).toLowerCase();
    const value = (m[3] as string).trim();
    if (m[2]) styled.note('a skinparam for one stereotype', line.span);
    if (value === '{' || value.endsWith('{')) {
      block = m[2] ? '\u0000' : name;
      continue;
    }
    if (!m[2]) settings.set(name, { value, span: line.span });
  }
  const used = new Set<string>();
  const skin: Skin = {
    get: name => settings.get(name),
    color(name) {
      const s = settings.get(name);
      if (!s) return undefined;
      used.add(name);
      const c = plantColor(s.value);
      if (!c) {
        say(
          'invalid-value',
          'warning',
          `"${s.value.slice(0, 40)}" is not a colour this reader knows.`,
          s.span
        );
        return undefined;
      }
      return c.color;
    },
    finish() {
      const left = [...settings.entries()].filter(
        ([k]) => !used.has(k) && !k.startsWith('\u0000')
      );
      const first = left[0];
      if (!first) return;
      say(
        'unsupported-style',
        'info',
        `These skinparam settings are not read: ${left
          .map(([k]) => k)
          .slice(0, 12)
          .join(
            ', '
          )}${left.length > 12 ? ` and ${left.length - 12} more` : ''}.`,
        first[1].span
      );
    },
  };
  return { rest, skin };
}

/** The fill, outline and text colours skinparam gives an element
 *  (`classBackgroundColor`, `classBorderColor`, `classFontColor`). */
export function skinStyle(skin: Skin, element: string): NodeStyle {
  const style: NodeStyle = {};
  const fill = skin.color(`${element}backgroundcolor`);
  const line = skin.color(`${element}bordercolor`);
  const text = skin.color(`${element}fontcolor`);
  if (fill) style.fill = fill;
  if (line) style.color = line;
  if (text) style.textColor = text;
  return style;
}

/** A node's style with `over`'s fields written on top of `base`'s, or
 *  undefined when there are none. */
export function mergeStyles<S extends object>(
  base: S | undefined,
  over: S | undefined
): S | undefined {
  const out = { ...(base ?? {}), ...(over ?? {}) } as S;
  return Object.keys(out).length ? out : undefined;
}
