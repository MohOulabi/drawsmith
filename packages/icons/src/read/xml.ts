/*
 * A small reader for the XML in icon files. It knows elements, attributes,
 * text, comments, CDATA, processing instructions and a DOCTYPE (skipped,
 * with any internal subset); it never expands an entity beyond the five XML
 * names and numeric references, and never fetches anything. Anything it
 * does not understand is an error, never passed on.
 */

/** An element with its attributes and children. */
export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  /** Text directly inside, joined (for `<style>`). */
  text: string;
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** `s` with its entity references replaced, or undefined when it holds
 *  one that is not an XML built-in or a character reference. */
function decode(s: string): string | undefined {
  let ok = true;
  const out = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (_, ref: string) => {
    if (ref[0] === '#') {
      const code =
        ref[1] === 'x' || ref[1] === 'X'
          ? Number.parseInt(ref.slice(2), 16)
          : Number.parseInt(ref.slice(1), 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff) {
        ok = false;
        return '';
      }
      return String.fromCodePoint(code);
    }
    const named = NAMED[ref.toLowerCase()];
    if (named === undefined) ok = false;
    return named ?? '';
  });
  return ok ? out : undefined;
}

const NAME = /[A-Za-z_:][-A-Za-z0-9_:.]*/y;
const ATTR = /\s+([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/y;

/** The outcome of reading: the root elements, or why it failed. */
export type XmlRead =
  | { ok: true; roots: XmlElement[] }
  | { ok: false; reason: string };

/** Reads `text`, which must be well formed. */
export function readXml(text: string): XmlRead {
  const roots: XmlElement[] = [];
  const stack: XmlElement[] = [];
  let at = 0;
  const fail = (reason: string): XmlRead => ({ ok: false, reason });
  while (at < text.length) {
    const lt = text.indexOf('<', at);
    const chunk = lt < 0 ? text.slice(at) : text.slice(at, lt);
    if (chunk.trim() !== '') {
      const parent = stack[stack.length - 1];
      const t = decode(chunk);
      if (t === undefined) return fail('an unknown entity in text');
      if (parent) parent.text += t;
      else return fail('text outside any element');
    }
    if (lt < 0) break;
    at = lt;
    if (text.startsWith('<!--', at)) {
      const end = text.indexOf('-->', at + 4);
      if (end < 0) return fail('an unclosed comment');
      at = end + 3;
    } else if (text.startsWith('<![CDATA[', at)) {
      const end = text.indexOf(']]>', at + 9);
      if (end < 0) return fail('an unclosed CDATA section');
      const parent = stack[stack.length - 1];
      if (parent) parent.text += text.slice(at + 9, end);
      at = end + 3;
    } else if (text.startsWith('<?', at)) {
      const end = text.indexOf('?>', at + 2);
      if (end < 0) return fail('an unclosed processing instruction');
      at = end + 2;
    } else if (
      text.startsWith('<!DOCTYPE', at) ||
      text.startsWith('<!doctype', at)
    ) {
      /* Skipped whole, internal subset and all: its entities are never
         used, so a reference to one fails above. */
      const open = text.indexOf('[', at);
      const close = text.indexOf('>', at);
      if (close < 0) return fail('an unclosed DOCTYPE');
      if (open >= 0 && open < close) {
        const end = text.indexOf(']>', open);
        if (end < 0) return fail('an unclosed DOCTYPE');
        at = end + 2;
      } else at = close + 1;
    } else if (text.startsWith('</', at)) {
      NAME.lastIndex = at + 2;
      const m = NAME.exec(text);
      const top = stack.pop();
      if (!m || !top || top.name !== m[0])
        return fail('a closing tag that does not match');
      const end = text.indexOf('>', NAME.lastIndex);
      if (end < 0 || text.slice(NAME.lastIndex, end).trim() !== '')
        return fail('a malformed closing tag');
      at = end + 1;
    } else {
      NAME.lastIndex = at + 1;
      const m = NAME.exec(text);
      if (!m) return fail('a malformed tag');
      /* No prototype, so an attribute named `__proto__` is only a name. */
      const attrs: Record<string, string> = Object.create(null);
      const el: XmlElement = { name: m[0], attrs, children: [], text: '' };
      at = NAME.lastIndex;
      for (;;) {
        ATTR.lastIndex = at;
        const a = ATTR.exec(text);
        if (!a) break;
        const value = decode(a[3] ?? a[4] ?? '');
        if (value === undefined)
          return fail('an unknown entity in an attribute');
        if (Object.hasOwn(el.attrs, a[1] as string))
          return fail('an attribute given twice');
        el.attrs[a[1] as string] = value;
        at = ATTR.lastIndex;
      }
      while (/\s/.test(text[at] ?? '')) at++;
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(el);
      else roots.push(el);
      if (text.startsWith('/>', at)) at += 2;
      else if (text[at] === '>') {
        at += 1;
        stack.push(el);
      } else return fail('a malformed tag');
    }
  }
  if (stack.length > 0) return fail('an element that is never closed');
  return { ok: true, roots };
}
