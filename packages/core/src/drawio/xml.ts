/**
 * A small, tolerant XML reader: enough of XML for the files draw.io writes,
 * with no DOM. It reads elements, their attributes and their text, skips
 * comments, processing instructions and a document type, and never throws.
 * Text that ends early, or tags that do not match, give what was read with
 * `complete` false. It runs in time linear in the text: every search moves
 * forward, and a closing tag looks at most `CLOSE_REACH` open elements back.
 */

/** One element: its name, attributes in the order written, child elements
 *  and the text directly inside it. */
export interface XmlElement {
  readonly name: string;
  readonly attrs: ReadonlyMap<string, string>;
  readonly children: XmlElement[];
  /** The text directly inside, entities decoded, pieces joined. */
  text: string;
}

/** What `readXml` found. */
export interface XmlRead {
  /** The first element at the top, or null when there is none. */
  root: XmlElement | null;
  /** False when the text ended inside something, or a closing tag matched
   *  nothing open. */
  complete: boolean;
}

/** How many open elements a closing tag looks back through for its match;
 *  a closing tag that matches none of them is passed over. */
const CLOSE_REACH = 64;

const NAMED: Record<string, string> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

const ENTITY =
  /&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,10}|[A-Za-z][A-Za-z0-9]{0,31});/g;

/** A code point as text, or the replacement character when it is not one. */
function codePoint(n: number): string {
  return Number.isInteger(n) &&
    n > 0 &&
    n <= 0x10ffff &&
    !(n >= 0xd800 && n <= 0xdfff)
    ? String.fromCodePoint(n)
    : '�';
}

/** Decodes XML's five named entities and character references; any other
 *  name is left as written. */
export function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(ENTITY, (whole, body: string) => {
    if (body[0] === '#')
      return codePoint(
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10)
      );
    return NAMED[body] ?? whole;
  });
}

/** An attribute value as XML reads it: tabs and line breaks written as
 *  they are become spaces, and entities are decoded after that, so `&#10;`
 *  stays a line break. */
function attributeValue(raw: string): string {
  return decodeXmlEntities(raw.replace(/[\t\n\r]/g, ' '));
}

function isSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

/** Whether a character can end a name. */
function endsName(c: number): boolean {
  return isSpace(c) || c === 47 /* / */ || c === 62 /* > */ || c === 61 /* = */;
}

interface Open {
  element: XmlElement;
  text: string[];
}

function close(open: Open): void {
  if (open.text.length > 0) open.element.text = open.text.join('');
}

/**
 * Reads XML text into elements. Never throws; see the module comment.
 */
export function readXml(text: string): XmlRead {
  const stack: Open[] = [];
  let root: XmlElement | null = null;
  let complete = true;
  let done = false;
  let i = 0;
  const n = text.length;

  const addText = (piece: string): void => {
    const top = stack[stack.length - 1];
    if (top && piece) top.text.push(piece);
  };

  while (i < n && !done) {
    const lt = text.indexOf('<', i);
    if (lt < 0) {
      addText(decodeXmlEntities(text.slice(i)));
      break;
    }
    if (lt > i) addText(decodeXmlEntities(text.slice(i, lt)));
    i = lt;
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end < 0) {
        complete = false;
        break;
      }
      i = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', i)) {
      const end = text.indexOf(']]>', i + 9);
      if (end < 0) {
        complete = false;
        addText(text.slice(i + 9));
        break;
      }
      addText(text.slice(i + 9, end));
      i = end + 3;
      continue;
    }
    if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i + 2);
      if (end < 0) {
        complete = false;
        break;
      }
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!', i)) {
      // A document type: its internal subset, if any, ends at `]>`.
      const gt = text.indexOf('>', i + 2);
      const bracket = text.indexOf('[', i + 2);
      const end =
        bracket >= 0 && (gt < 0 || bracket < gt)
          ? text.indexOf(']>', bracket)
          : gt;
      if (end < 0) {
        complete = false;
        break;
      }
      i = end + (text[end] === ']' ? 2 : 1);
      continue;
    }
    if (text.startsWith('</', i)) {
      const gt = text.indexOf('>', i + 2);
      if (gt < 0) {
        complete = false;
        break;
      }
      const name = text.slice(i + 2, gt).trim();
      i = gt + 1;
      let at = -1;
      for (
        let k = stack.length - 1;
        k >= 0 && k >= stack.length - CLOSE_REACH;
        k--
      )
        if ((stack[k] as Open).element.name === name) {
          at = k;
          break;
        }
      if (at < 0) {
        complete = false;
        continue;
      }
      if (at !== stack.length - 1) complete = false;
      while (stack.length > at) close(stack.pop() as Open);
      if (stack.length === 0) done = true;
      continue;
    }
    // A start tag, or a `<` that starts nothing, which is text.
    let j = i + 1;
    while (j < n && !endsName(text.charCodeAt(j))) j++;
    if (j === i + 1) {
      addText('<');
      i++;
      continue;
    }
    const name = text.slice(i + 1, j);
    const attrs = new Map<string, string>();
    let selfClosing = false;
    let ended = false;
    while (j < n) {
      const c = text.charCodeAt(j);
      if (isSpace(c)) {
        j++;
        continue;
      }
      if (c === 62 /* > */) {
        j++;
        ended = true;
        break;
      }
      if (c === 47 /* / */) {
        if (text.charCodeAt(j + 1) === 62) {
          j += 2;
          selfClosing = true;
          ended = true;
          break;
        }
        j++;
        continue;
      }
      let k = j;
      while (k < n && !endsName(text.charCodeAt(k))) k++;
      const key = text.slice(j, k);
      if (k === j) {
        // A lone `=`: skip it.
        j++;
        continue;
      }
      j = k;
      while (j < n && isSpace(text.charCodeAt(j))) j++;
      if (text.charCodeAt(j) !== 61 /* = */) {
        if (!attrs.has(key)) attrs.set(key, '');
        continue;
      }
      j++;
      while (j < n && isSpace(text.charCodeAt(j))) j++;
      const q = text.charCodeAt(j);
      let value: string;
      if (q === 34 || q === 39) {
        const end = text.indexOf(q === 34 ? '"' : "'", j + 1);
        if (end < 0) {
          j = n;
          break;
        }
        value = text.slice(j + 1, end);
        j = end + 1;
      } else {
        let e = j;
        while (
          e < n &&
          !isSpace(text.charCodeAt(e)) &&
          text.charCodeAt(e) !== 62
        )
          e++;
        value = text.slice(j, e);
        j = e;
      }
      if (!attrs.has(key)) attrs.set(key, attributeValue(value));
    }
    i = j;
    if (!ended) {
      complete = false;
      break;
    }
    const element: XmlElement = { name, attrs, children: [], text: '' };
    const parent = stack[stack.length - 1];
    if (parent) parent.element.children.push(element);
    else if (root === null) root = element;
    else {
      // A second element at the top: not part of the document.
      complete = false;
      done = true;
      break;
    }
    if (!selfClosing) stack.push({ element, text: [] });
    else if (!parent) done = true;
  }
  if (stack.length > 0) complete = false;
  while (stack.length > 0) close(stack.pop() as Open);
  return { root, complete };
}

/** The first child element of `parent` with this name. */
export function childNamed(
  parent: XmlElement,
  name: string
): XmlElement | undefined {
  return parent.children.find(c => c.name === name);
}
