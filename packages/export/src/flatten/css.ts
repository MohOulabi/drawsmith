/*
 * The CSS the flattener reads: declaration lists (a `style` attribute, a
 * rule's body), the rules of a `<style>` element with `@media` blocks one
 * level deep, and `var()` with fallbacks and chains.
 */

/** A property and its value, both trimmed. */
export type Declaration = [property: string, value: string];

/** A rule: its selector list, the media condition round it, if any, and
 *  its declarations. */
export interface CssRule {
  selectors: string[];
  media?: string;
  declarations: Declaration[];
}

/** Splits `s` at every top-level `sep`, outside brackets and quotes. */
export function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === sep && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The declarations of a declaration list, in order. A later declaration
 *  of the same property is kept after the earlier one; `!important` is
 *  dropped. */
export function parseDeclarations(list: string): Declaration[] {
  const out: Declaration[] = [];
  for (const part of splitTop(stripComments(list), ';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const property = part.slice(0, colon).trim();
    const value = part
      .slice(colon + 1)
      .replace(/!\s*important\s*$/i, '')
      .trim();
    if (property) out.push([property, value]);
  }
  return out;
}

/** Writes declarations back as a `style` value. */
export function writeDeclarations(list: Declaration[]): string {
  return list.map(([p, v]) => `${p}:${v}`).join(';');
}

/** The index of the bracket that closes the one opened at `open`, or -1. */
function closing(s: string, open: number, o: string, c: string): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === o) depth++;
    else if (ch === c && --depth === 0) return i;
  }
  return -1;
}

/** The rules of a stylesheet, with the condition of the `@media` block
 *  round each. Other at-rules are skipped. */
export function parseStylesheet(css: string, media?: string): CssRule[] {
  const src = stripComments(css);
  const out: CssRule[] = [];
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    const prelude = src.slice(i, open).trim();
    const close = closing(src, open, '{', '}');
    if (close < 0) break;
    const body = src.slice(open + 1, close);
    if (prelude.startsWith('@media'))
      out.push(...parseStylesheet(body, prelude.slice(6).trim()));
    else if (!prelude.startsWith('@'))
      out.push({
        selectors: splitTop(prelude, ',').map(s => s.trim()),
        ...(media !== undefined && { media }),
        declarations: parseDeclarations(body),
      });
    i = close + 1;
  }
  return out;
}

/** Looks up a custom property's raw value. */
export type VarLookup = (name: string) => string | undefined;

/**
 * `value` with every `var()` replaced, as CSS computes it: a defined
 * variable by its own value, resolved in turn, else the fallback, else the
 * whole value is invalid and the result is undefined. A variable that
 * refers back to itself counts as undefined.
 */
export function resolveVars(
  value: string,
  lookup: VarLookup,
  seen: ReadonlySet<string> = new Set()
): string | undefined {
  let out = '';
  let i = 0;
  for (;;) {
    const at = value.indexOf('var(', i);
    if (at < 0) return out + value.slice(i);
    out += value.slice(i, at);
    const close = closing(value, at + 3, '(', ')');
    if (close < 0) return undefined;
    const args = value.slice(at + 4, close);
    const comma = splitTop(args, ',');
    const name = (comma[0] as string).trim();
    const fallback =
      comma.length > 1 ? args.slice(args.indexOf(',') + 1) : undefined;
    let got: string | undefined;
    const raw = seen.has(name) ? undefined : lookup(name);
    if (raw !== undefined)
      got = resolveVars(raw, lookup, new Set([...seen, name]));
    if (got === undefined && fallback !== undefined)
      got = resolveVars(fallback.trim(), lookup, seen);
    if (got === undefined) return undefined;
    out += got;
    i = close + 1;
  }
}
