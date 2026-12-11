/* Where things are in JSON text: the line and column of a syntax error,
   and of the value a validation issue's path names. Runtimes word
   `JSON.parse` errors differently (Bun gives no position at all), so the
   command reads the text itself to say the same thing everywhere. Lines and
   columns count from 1; a column counts UTF-16 code units, as editors that
   speak the Language Server Protocol do. */

/** A place in a text, counted from 1. */
export interface Position {
  line: number;
  column: number;
}

/** A JSON syntax error with where it is. */
export interface JsonSyntaxError extends Position {
  message: string;
}

/** One step of a path: an object key or an array index. */
export type PathStep = string | number;

interface Located {
  at: number;
  /** Just past the value's last character. */
  end: number;
  /** For an object: where each key's name starts, and the value's node. */
  keys?: Map<string, { key: number; value: Located }>;
  items?: Located[];
}

class Fail extends Error {
  readonly at: number;
  constructor(message: string, at: number) {
    super(message);
    this.at = at;
  }
}

const WHITESPACE = new Set([' ', '\t', '\n', '\r']);

class Reader {
  i = 0;
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }

  skip(): void {
    while (WHITESPACE.has(this.text[this.i] as string)) this.i++;
  }

  value(): Located {
    this.skip();
    const at = this.i;
    const c = this.text[this.i];
    if (c === '{') return this.object(at);
    if (c === '[') return this.array(at);
    if (c === '"') {
      this.string();
      return { at, end: this.i };
    }
    if (c === '-' || (c !== undefined && c >= '0' && c <= '9')) {
      this.number();
      return { at, end: this.i };
    }
    for (const word of ['true', 'false', 'null']) {
      if (this.text.startsWith(word, this.i)) {
        this.i += word.length;
        return { at, end: this.i };
      }
    }
    if (c === undefined)
      throw new Fail('The text ends where a value should be.', at);
    throw new Fail(`Unexpected ${describe(c)} where a value should be.`, at);
  }

  object(at: number): Located {
    const keys = new Map<string, { key: number; value: Located }>();
    this.i++;
    this.skip();
    if (this.text[this.i] === '}') {
      this.i++;
      return { at, end: this.i, keys };
    }
    for (;;) {
      this.skip();
      const keyAt = this.i;
      if (this.text[this.i] !== '"')
        throw new Fail(
          `Expected a property name in double quotes, found ${describe(this.text[this.i])}.`,
          keyAt
        );
      const key = this.string();
      this.skip();
      if (this.text[this.i] !== ':')
        throw new Fail(
          `Expected ':' after a property name, found ${describe(this.text[this.i])}.`,
          this.i
        );
      this.i++;
      const value = this.value();
      // A repeated key keeps its first place, as JSON.parse keeps its
      // first place in the object's key order, and its last value.
      const seen = keys.get(key);
      keys.set(key, { key: seen?.key ?? keyAt, value });
      this.skip();
      const c = this.text[this.i];
      if (c === ',') {
        this.i++;
        continue;
      }
      if (c === '}') {
        this.i++;
        return { at, end: this.i, keys };
      }
      throw new Fail(
        `Expected ',' or '}' in an object, found ${describe(c)}.`,
        this.i
      );
    }
  }

  array(at: number): Located {
    const items: Located[] = [];
    this.i++;
    this.skip();
    if (this.text[this.i] === ']') {
      this.i++;
      return { at, end: this.i, items };
    }
    for (;;) {
      items.push(this.value());
      this.skip();
      const c = this.text[this.i];
      if (c === ',') {
        this.i++;
        continue;
      }
      if (c === ']') {
        this.i++;
        return { at, end: this.i, items };
      }
      throw new Fail(
        `Expected ',' or ']' in an array, found ${describe(c)}.`,
        this.i
      );
    }
  }

  string(): string {
    const start = this.i;
    this.i++;
    let out = '';
    for (;;) {
      const c = this.text[this.i];
      if (c === undefined) throw new Fail('A string is not closed.', start);
      if (c === '"') {
        this.i++;
        return out;
      }
      if (c === '\\') {
        const e = this.text[this.i + 1];
        if (e === 'u') {
          const hex = this.text.slice(this.i + 2, this.i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex))
            throw new Fail('A \\u escape needs four hex digits.', this.i);
          out += String.fromCharCode(Number.parseInt(hex, 16));
          this.i += 6;
          continue;
        }
        const plain = ESCAPES[e as string];
        if (plain === undefined)
          throw new Fail(
            `${describe(`\\${e ?? ''}`)} is not a JSON escape.`,
            this.i
          );
        out += plain;
        this.i += 2;
        continue;
      }
      if (c < ' ')
        throw new Fail(
          'A control character must be escaped in a string.',
          this.i
        );
      out += c;
      this.i++;
    }
  }

  number(): void {
    const match = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(
      this.text.slice(this.i, this.i + 400)
    );
    if (!match)
      throw new Fail('A number is not written as JSON allows.', this.i);
    this.i += match[0].length;
  }
}

const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
};

function describe(c: string | undefined): string {
  if (c === undefined) return 'the end of the text';
  return JSON.stringify(c);
}

function read(text: string): Located {
  const reader = new Reader(text);
  const root = reader.value();
  reader.skip();
  if (reader.i < text.length)
    throw new Fail(
      `Unexpected ${describe(text[reader.i])} after the end of the JSON value.`,
      reader.i
    );
  return root;
}

/** The line and column of an offset into a text. */
export function positionAt(text: string, offset: number): Position {
  let line = 1;
  let start = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') {
      line++;
      start = i + 1;
    }
  }
  return { line, column: offset - start + 1 };
}

/** The first syntax error in JSON text, or undefined when it is valid. */
export function findJsonError(text: string): JsonSyntaxError | undefined {
  try {
    read(text);
    return undefined;
  } catch (error) {
    if (!(error instanceof Fail)) throw error;
    return { ...positionAt(text, error.at), message: error.message };
  }
}

/** Reads a path as `formatPath` in `@drawsmith/core/validate` writes it:
 *  `nodes[3].style.color`, `meta["odd key"]`. */
export function parsePath(path: string): PathStep[] | undefined {
  const steps: PathStep[] = [];
  let i = 0;
  while (i < path.length) {
    if (path[i] === '[') {
      const end =
        path[i + 1] === '"'
          ? closingQuote(path, i + 1) + 1
          : path.indexOf(']', i);
      if (end <= 0 || path[end] !== ']') return undefined;
      const inner = path.slice(i + 1, end);
      if (/^[0-9]+$/.test(inner)) steps.push(Number(inner));
      else {
        try {
          steps.push(String(JSON.parse(inner)));
        } catch {
          return undefined;
        }
      }
      i = end + 1;
    } else {
      if (path[i] === '.') i++;
      const match = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(path.slice(i));
      if (!match) return undefined;
      steps.push(match[0]);
      i += match[0].length;
    }
  }
  return steps;
}

function closingQuote(text: string, open: number): number {
  for (let i = open + 1; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '"') return i;
  }
  return -1;
}

/**
 * Reads valid JSON text once and gives a function that says where the value
 * a path names sits: the property's name for an object key, the value for
 * an array item. A path that runs past what the text holds (a required
 * field that is missing) gives the place of the deepest part that exists.
 * The function gives undefined when the text is not JSON or the path cannot
 * be read.
 */
export function jsonLocator(
  text: string
): (path: string) => Position | undefined {
  let root: Located | undefined;
  try {
    root = read(text);
  } catch {
    root = undefined;
  }
  return path => {
    const steps = parsePath(path);
    if (!root || !steps) return undefined;
    let node: Located = root;
    let at = node.at;
    for (const step of steps) {
      if (typeof step === 'number' && node.items) {
        const item = node.items[step];
        if (!item) break;
        node = item;
        at = item.at;
      } else if (node.keys) {
        const entry = node.keys.get(String(step));
        if (!entry) break;
        node = entry.value;
        at = entry.key;
      } else break;
    }
    return positionAt(text, at);
  };
}

/** The value `steps` lead to from `root`, as `['pages', 1, 'doc']` leads
 *  to the document of a file's second page. */
function within(
  root: Located,
  steps: readonly PathStep[]
): Located | undefined {
  let node: Located | undefined = root;
  for (const step of steps)
    node =
      typeof step === 'number'
        ? node?.items?.[step]
        : node?.keys?.get(step)?.value;
  return node;
}

/** A node's place to write into a document's text. */
export interface NodePlace {
  id: string;
  x: number;
  y: number;
}

interface Edit {
  at: number;
  end: number;
  text: string;
}

/**
 * Writes nodes' `x` and `y` into a document's JSON text, or into the
 * document `at` leads to inside it (a page of a file), and changes nothing
 * else: values already there are replaced where they stand, and missing
 * ones are added after the node's last property in the node's own style
 * (on one line, or one property a line at its indentation). Gives the text
 * unchanged when every place is already written, or when the text is not
 * a JSON object with a `nodes` array.
 */
export function writeNodePlaces(
  text: string,
  places: readonly NodePlace[],
  at: readonly PathStep[] = []
): string {
  let root: Located | undefined;
  try {
    root = within(read(text), at);
  } catch {
    return text;
  }
  const nodes = root?.keys?.get('nodes')?.value.items;
  if (!nodes) return text;
  const want = new Map(places.map(p => [p.id, p]));
  const edits: Edit[] = [];
  for (const node of nodes) {
    const keys = node.keys;
    const id = keys?.get('id')?.value;
    if (!keys || !id) continue;
    const name = text.slice(id.at, id.end);
    let place: NodePlace | undefined;
    try {
      place = want.get(JSON.parse(name) as string);
    } catch {
      place = undefined;
    }
    if (!place) continue;
    const x = keys.get('x')?.value;
    const y = keys.get('y')?.value;
    if (x && y) {
      for (const [v, n] of [
        [x, place.x],
        [y, place.y],
      ] as const)
        if (Number(text.slice(v.at, v.end)) !== n)
          edits.push({ at: v.at, end: v.end, text: String(n) });
      continue;
    }
    if (x || y) continue;
    edits.push(insertion(text, node, place));
  }
  if (edits.length === 0) return text;
  edits.sort((a, b) => b.at - a.at);
  let out = text;
  for (const e of edits) out = out.slice(0, e.at) + e.text + out.slice(e.end);
  return out;
}

const BOUNDS = new Set(['x', 'y', 'w', 'h']);

/**
 * Takes `x`, `y`, `w` and `h` off the named groups in a document's JSON
 * text, or in the document `at` leads to inside it, and changes nothing
 * else: each key goes with the comma and space
 * that separate it from its neighbour, so what is left reads as it was
 * written. Gives the text unchanged when no named group has any of them,
 * or when the text is not a JSON object with a `groups` array.
 */
export function dropGroupBounds(
  text: string,
  ids: ReadonlySet<string>,
  at: readonly PathStep[] = []
): string {
  let root: Located | undefined;
  try {
    root = within(read(text), at);
  } catch {
    return text;
  }
  const groups = root?.keys?.get('groups')?.value.items;
  if (!groups) return text;
  const edits: Edit[] = [];
  for (const group of groups) {
    const keys = group.keys;
    const id = keys?.get('id')?.value;
    if (!keys || !id) continue;
    let name: unknown;
    try {
      name = JSON.parse(text.slice(id.at, id.end));
    } catch {
      continue;
    }
    if (typeof name !== 'string' || !ids.has(name)) continue;
    const entries = [...keys].sort((a, b) => a[1].key - b[1].key);
    // Each run of keys to drop goes up to the key kept after it, or, at
    // the end, from the key kept before it.
    for (let i = 0; i < entries.length; ) {
      if (!BOUNDS.has(entries[i]?.[0] as string)) {
        i++;
        continue;
      }
      let j = i;
      while (j < entries.length && BOUNDS.has(entries[j]?.[0] as string)) j++;
      const first = entries[i]?.[1] as { key: number; value: Located };
      const last = entries[j - 1]?.[1] as { key: number; value: Located };
      const after = entries[j]?.[1];
      const before = entries[i - 1]?.[1];
      if (after) edits.push({ at: first.key, end: after.key, text: '' });
      else if (before)
        edits.push({ at: before.value.end, end: last.value.end, text: '' });
      i = j;
    }
  }
  if (edits.length === 0) return text;
  edits.sort((a, b) => b.at - a.at);
  let out = text;
  for (const e of edits) out = out.slice(0, e.at) + out.slice(e.end);
  return out;
}

function insertion(text: string, node: Located, place: NodePlace): Edit {
  const close = node.end - 1;
  let last: { key: number; value: Located } | undefined;
  for (const entry of node.keys?.values() ?? [])
    if (!last || entry.value.end > last.value.end) last = entry;
  const pair = (sep: string): string => `"x": ${place.x},${sep}"y": ${place.y}`;
  if (!last) return { at: node.at + 1, end: close, text: ` ${pair(' ')} ` };
  if (!text.slice(node.at, node.end).includes('\n'))
    return { at: last.value.end, end: last.value.end, text: `, ${pair(' ')}` };
  const lineStart = text.lastIndexOf('\n', last.key) + 1;
  const indent = /^[ \t]*/.exec(text.slice(lineStart, last.key))?.[0] ?? '';
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  return {
    at: last.value.end,
    end: last.value.end,
    text: `,${newline}${indent}${pair(`${newline}${indent}`)}`,
  };
}
