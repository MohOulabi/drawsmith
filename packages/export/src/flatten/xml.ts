/*
 * The smallest XML reader and writer the flattener needs: elements,
 * attributes in their written order, text, and anything else (comments,
 * processing instructions, a doctype, CDATA) kept as written. No DOM, so it
 * runs in every engine, and the writer gives the same bytes for the same
 * tree everywhere.
 */

/** An attribute, its value decoded. */
export interface XmlAttr {
  name: string;
  value: string;
}

/** An element and what it holds. */
export interface XmlElement {
  kind: 'element';
  name: string;
  attrs: XmlAttr[];
  children: XmlNode[];
}

/** Character data, decoded. */
export interface XmlText {
  kind: 'text';
  text: string;
}

/** A comment, processing instruction, doctype or CDATA section, as
 *  written. */
export interface XmlRaw {
  kind: 'raw';
  raw: string;
}

export type XmlNode = XmlElement | XmlText | XmlRaw;

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, ref: string) => {
    if (ref[0] !== '#') return NAMED[ref] ?? all;
    const code =
      ref[1] === 'x' || ref[1] === 'X'
        ? Number.parseInt(ref.slice(2), 16)
        : Number.parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

function fail(message: string, at: number): never {
  throw new Error(`flattenSvg: ${message} at offset ${at}`);
}

const NAME_RE = /[^\s/>=]+/y;
const ATTR_RE = /\s*([^\s/>=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

/** Reads an XML document into a list of top-level nodes. Throws on markup
 *  it cannot read. */
export function parseXml(source: string): XmlNode[] {
  const top: XmlNode[] = [];
  const stack: XmlElement[] = [];
  const add = (node: XmlNode): void => {
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else top.push(node);
  };
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    const end = lt < 0 ? source.length : lt;
    if (end > i) add({ kind: 'text', text: decode(source.slice(i, end)) });
    if (lt < 0) break;
    i = lt;
    if (source.startsWith('<!--', i)) {
      const close = source.indexOf('-->', i + 4);
      if (close < 0) fail('unclosed comment', i);
      add({ kind: 'raw', raw: source.slice(i, close + 3) });
      i = close + 3;
    } else if (source.startsWith('<![CDATA[', i)) {
      const close = source.indexOf(']]>', i);
      if (close < 0) fail('unclosed CDATA section', i);
      add({ kind: 'raw', raw: source.slice(i, close + 3) });
      i = close + 3;
    } else if (source.startsWith('<?', i) || source.startsWith('<!', i)) {
      const close = source.indexOf('>', i);
      if (close < 0) fail('unclosed declaration', i);
      add({ kind: 'raw', raw: source.slice(i, close + 1) });
      i = close + 1;
    } else if (source.startsWith('</', i)) {
      const close = source.indexOf('>', i);
      if (close < 0) fail('unclosed end tag', i);
      const name = source.slice(i + 2, close).trim();
      const open = stack.pop();
      if (!open || open.name !== name) fail(`unexpected </${name}>`, i);
      i = close + 1;
    } else {
      NAME_RE.lastIndex = i + 1;
      const name = NAME_RE.exec(source)?.[0];
      if (!name) fail('element without a name', i);
      const el: XmlElement = { kind: 'element', name, attrs: [], children: [] };
      i = NAME_RE.lastIndex;
      for (;;) {
        ATTR_RE.lastIndex = i;
        const m = ATTR_RE.exec(source);
        if (!m) break;
        el.attrs.push({
          name: m[1] as string,
          value: decode(m[2] ?? m[3] ?? ''),
        });
        i = ATTR_RE.lastIndex;
      }
      while (/\s/.test(source[i] ?? '')) i++;
      add(el);
      if (source.startsWith('/>', i)) i += 2;
      else if (source[i] === '>') {
        i++;
        stack.push(el);
      } else fail(`unreadable tag <${name}>`, i);
    }
  }
  if (stack.length > 0) fail(`unclosed <${stack[stack.length - 1]?.name}>`, i);
  return top;
}

/* Bidirectional controls are invisible, so the writer spells them as
   character references a reader can see. */
const BIDI_RE = /[‎‏‪-‮⁦-⁩]/g;

function escapeXml(s: string, quote: boolean): string {
  let out = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  if (quote) out = out.replace(/"/g, '&quot;');
  return out.replace(
    BIDI_RE,
    c => `&#x${(c.codePointAt(0) as number).toString(16)};`
  );
}

/** Writes nodes back as markup. Text inside `<style>` and `<script>` is
 *  written as it is. */
export function writeXml(nodes: XmlNode[], parent = ''): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'raw') out += node.raw;
    else if (node.kind === 'text')
      out +=
        parent === 'style' || parent === 'script'
          ? node.text
          : escapeXml(node.text, false);
    else {
      out += `<${node.name}`;
      for (const a of node.attrs)
        out += ` ${a.name}="${escapeXml(a.value, true)}"`;
      out +=
        node.children.length === 0
          ? '/>'
          : `>${writeXml(node.children, node.name)}</${node.name}>`;
    }
  }
  return out;
}

/** The value of an attribute, or undefined. */
export function attr(el: XmlElement, name: string): string | undefined {
  return el.attrs.find(a => a.name === name)?.value;
}

/** Sets an attribute in place, or adds it at the end; undefined removes
 *  it. */
export function setAttr(
  el: XmlElement,
  name: string,
  value: string | undefined
): void {
  const at = el.attrs.findIndex(a => a.name === name);
  if (value === undefined) {
    if (at >= 0) el.attrs.splice(at, 1);
  } else if (at >= 0) (el.attrs[at] as XmlAttr).value = value;
  else el.attrs.push({ name, value });
}
