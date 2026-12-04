/*
 * Names in a code block that have a reference entry, linked to it. A name
 * is linked where the block imports it from a `@drawsmith/*` entry, and a
 * prop where it is written on such a component (`<Diagram onNodeClick>`).
 * Local names, strings and comments are never linked. The same spots are
 * found for a file shown by an example and for a fence on a page, and the
 * same links are listed under the block for keyboard readers.
 */

/** A name to link: where it stands in the code, from line 1 and column 0,
 *  its text, and the entry it links to. */
export interface LinkSpot {
  line: number;
  col: number;
  name: string;
  href: string;
}

/** One linked name, for the list under a block. */
export interface CodeName {
  name: string;
  href: string;
}

/** Where a name of the API links to, or undefined. */
export type LinkFor = (name: string) => string | undefined;

/** The names a file imports from the library, by the local name they
 *  have in the file, with the name they are exported as. */
export function importedNames(code: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of code.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]@drawsmith\/[^'"]+['"]/g
  ))
    for (const part of (m[1] ?? '').split(',')) {
      const words = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/);
      const name = words[0]?.trim();
      const local = (words[1] ?? words[0])?.trim();
      if (name && local && /^[A-Za-z_$][\w$]*$/.test(local))
        out.set(local, name);
    }
  return out;
}

/** The place of offset `at` in `code`, as line from 1 and column from 0. */
function placeOf(starts: number[], at: number): { line: number; col: number } {
  let line = 0;
  while (line + 1 < starts.length && (starts[line + 1] ?? 0) <= at) line++;
  return { line: line + 1, col: at - (starts[line] ?? 0) };
}

/** The props written on each opening tag of `component` in `code`, with
 *  the offset each name starts at. */
function propsOf(
  code: string,
  component: string
): { name: string; at: number }[] {
  const out: { name: string; at: number }[] = [];
  const open = new RegExp(`<${component.replace('$', '\\$')}(?=[\\s/>])`, 'g');
  for (const m of code.matchAll(open)) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote = '';
    while (i < code.length) {
      const c = code[i] ?? '';
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === "'" || c === '"' || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 0 && c === '>') break;
      else if (
        depth === 0 &&
        /[A-Za-z]/.test(c) &&
        /[\s]/.test(code[i - 1] ?? '')
      ) {
        const word = /^[A-Za-z][\w-]*/.exec(code.slice(i))?.[0] ?? '';
        out.push({ name: word, at: i });
        i += word.length;
        continue;
      }
      i++;
    }
  }
  return out;
}

/** Every spot in `code` to link, in order. */
export function linkSpots(code: string, linkFor: LinkFor): LinkSpot[] {
  const starts = [0];
  for (let i = 0; i < code.length; i++)
    if (code[i] === '\n') starts.push(i + 1);
  const spots: LinkSpot[] = [];
  const imported = importedNames(code);
  for (const [local, name] of imported) {
    const href = linkFor(name);
    if (!href) continue;
    for (const m of code.matchAll(
      new RegExp(`(?<![\\w$.])${local.replace('$', '\\$')}(?![\\w$])`, 'g')
    ))
      spots.push({ ...placeOf(starts, m.index), name: local, href });
    // A component's props link to the entry of each prop.
    if (/^[A-Z]/.test(name))
      for (const prop of propsOf(code, local)) {
        const href = linkFor(`${name}Props.${prop.name}`);
        if (href)
          spots.push({ ...placeOf(starts, prop.at), name: prop.name, href });
      }
  }
  return spots.sort((a, b) => a.line - b.line || a.col - b.col);
}

/** The names of `spots` once each, in the order they first appear. */
export function namesOf(spots: readonly LinkSpot[]): CodeName[] {
  const seen = new Map<string, CodeName>();
  for (const s of spots) {
    const key = `${s.name} ${s.href}`;
    if (!seen.has(key)) seen.set(key, { name: s.name, href: s.href });
  }
  return [...seen.values()];
}

/* The little of hast this needs, so the module does not depend on the
   package that defines it. */

/** A hast text node. */
export interface HastText {
  type: 'text';
  value: string;
}

/** A hast element. */
export interface HastElement {
  type: 'element';
  tagName: string;
  properties: Record<string, unknown>;
  children: HastNode[];
}

/** A hast node this module meets. */
export type HastNode = HastElement | HastText | { type: string };

function isElement(node: HastNode): node is HastElement {
  return node.type === 'element';
}

/** The text a node holds. */
export function textOf(node: HastNode): string {
  if (node.type === 'text') return (node as HastText).value;
  if (isElement(node)) return node.children.map(textOf).join('');
  return '';
}

/** Whether an element has the class `name`. */
export function hasClass(node: HastNode, name: string): boolean {
  if (!isElement(node)) return false;
  const c = node.properties.className ?? node.properties.class;
  const list = Array.isArray(c) ? c : String(c ?? '').split(/\s+/);
  return list.includes(name);
}

/** The line elements of Shiki's `<code>`, in order. */
export function linesOf(code: HastElement): HastElement[] {
  return code.children.filter(
    (c): c is HastElement => isElement(c) && hasClass(c, 'line')
  );
}

/**
 * Wraps each token that a spot names, exactly, in a link to its entry.
 * A link is out of the tab order: the block is one stop, and its names
 * are listed under it as ordinary links.
 */
export function applyLinks(
  code: HastElement,
  spots: readonly LinkSpot[]
): void {
  if (!spots.length) return;
  const byLine = new Map<number, LinkSpot[]>();
  for (const s of spots) byLine.set(s.line, [...(byLine.get(s.line) ?? []), s]);
  linesOf(code).forEach((line, i) => {
    const here = byLine.get(i + 1);
    if (!here) return;
    let col = 0;
    line.children = line.children.map(token => {
      const text = textOf(token);
      const at = col;
      col += text.length;
      const spot = here.find(s => s.col === at && s.name === text);
      if (!spot || !isElement(token)) return token;
      return {
        type: 'element',
        tagName: 'a',
        properties: {
          href: spot.href,
          className: ['code-link'],
          tabIndex: -1,
        },
        children: [token],
      } satisfies HastElement;
    });
  });
}
