/* A document written as JSON text, read while it is still being written,
   as a model's reply is. The text is scanned once: every place where a
   member of the document, or an element of `nodes`, `edges` or `groups`,
   has just ended is a place the text may be cut and closed. The last such
   place is cut, closed and parsed, so what is still unfinished (the last
   element, a half written field) waits until it is whole, and an element
   once read is never read differently. */

import { type CoerceNote, coerceDoc, type DiagramDoc } from '../index';

/** Options for `fromJson`. */
export interface FromJsonOptions {
  /**
   * The text is the start of a longer text still arriving. What is not
   * finished at its end (the last element of `nodes`, `edges` or `groups`,
   * any other field) is held back, and notes about a line or a group that
   * names something not read yet are left out, since it may still come.
   * Default false.
   */
  streaming?: boolean;
}

/** Where the text stops being JSON (`invalid-json`), or, for text read as
 *  complete, where it ends before the document does (`unfinished-json`).
 *  What follows, or what was not finished, is left out. */
export interface JsonInvalid {
  code: 'invalid-json' | 'unfinished-json';
  /** Always `warning`: what follows the place is left out. */
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** Where the last part read whole ends, counted from 1. */
  line: number;
  column: number;
}

/** What `fromJson` says about the text: where it stops being JSON, and
 *  what `coerceDoc` changed to make the document valid. */
export type JsonWarning = JsonInvalid | CoerceNote;

/** A document read from the text. */
export interface JsonRead {
  status: 'ok';
  /** A valid version 1 document. `coerceDoc` returns it unchanged. */
  doc: DiagramDoc;
  warnings: JsonWarning[];
  /** See `JsonEmpty`. */
  partial?: true;
}

/** No document: no text, text that is not a JSON object, or a document
 *  with no node and no group yet. */
export interface JsonEmpty {
  status: 'empty';
  /** `not-json` when the text does not start with `{`, else `empty`. */
  reason: 'empty' | 'not-json';
  warnings: JsonWarning[];
  /**
   * Only with `streaming`: the text may still become a document, or more
   * of one, because the object it starts has not been closed. Absent, the
   * result is final. Every result carries it the same way.
   */
  partial?: true;
}

/** What `fromJson` returns. */
export type FromJsonResult = JsonRead | JsonEmpty;

/** The members of a document whose elements are read one by one. */
const LISTS = new Set(['"nodes"', '"edges"', '"groups"']);

/** Notes about something that may still arrive, left out while it may. */
const WAITING = new Set(['dropped-edge', 'dropped-reference']);

/** An object or a list open at some point of the text. */
interface Open {
  /** `}` or `]`. */
  close: string;
  /** The next string in it is a key. */
  key: boolean;
  /** The last key read in it, as written. */
  name: string;
  /** It is a list of elements: the value of `nodes`, `edges` or `groups`
   *  in the document. */
  list: boolean;
}

/**
 * Reads a Drawsmith document written as JSON text, whole or still arriving,
 * into a valid document. It never throws.
 *
 * - The text starts with `{`, after white space. Anything after the
 *   object's end is ignored.
 * - The document is repaired by `coerceDoc`, whose notes are among the
 *   warnings.
 * - With `streaming`, the last element of `nodes`, `edges` and `groups`
 *   and any other field still being written are held back, so each
 *   element arrives once, whole, and keeps its id and its fields as the
 *   text grows. A line whose end has not arrived yet waits, and so does a
 *   `group` that names a group not read yet.
 * - Text that stops being JSON is read up to the last part that was whole,
 *   with an `invalid-json` warning. Text read as complete that ends before
 *   the document does is read as far as it is whole, with an
 *   `unfinished-json` warning.
 */
export function fromJson(
  text: string,
  options: FromJsonOptions = {}
): FromJsonResult {
  const streaming = options.streaming === true;
  const start = text.search(/\S/);
  if (start < 0)
    return {
      status: 'empty',
      reason: 'empty',
      warnings: [],
      ...(streaming ? { partial: true as const } : {}),
    };
  if (text[start] !== '{')
    return { status: 'empty', reason: 'not-json', warnings: [] };

  // Every place the text may be cut, with what closes it there.
  const cuts: [number, string][] = [];
  const stack: Open[] = [];
  /** Where the string or the bare value being read began, or -1. */
  let from = -1;
  let inString = false;
  let end = -1;
  let i = start;

  const ended = (at: number): void => {
    const top = stack.at(-1);
    if (!top) {
      end = at;
      return;
    }
    if (stack.length === 1) cuts.push([at, '}']);
    else if (top.list && stack.length === 2) cuts.push([at, `${top.close}}`]);
  };

  for (; i < text.length && end < 0; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') {
        inString = false;
        const top = stack.at(-1);
        if (top?.key) top.name = text.slice(from, i + 1);
        else ended(i + 1);
        from = -1;
      }
      continue;
    }
    if (from >= 0 && /[\s,:\]}]/.test(c as string)) {
      ended(i);
      from = -1;
    }
    if (c === '"') {
      inString = true;
      from = i;
    } else if (c === '{' || c === '[') {
      const parent = stack.at(-1);
      stack.push({
        close: c === '{' ? '}' : ']',
        key: c === '{',
        name: '',
        list: stack.length === 1 && LISTS.has(parent?.name ?? ''),
      });
      if (stack.length === 1) cuts.push([i + 1, '}']);
      else if (stack.length === 2 && stack[1]?.list)
        cuts.push([i + 1, `${stack[1].close}}`]);
    } else if (c === '}' || c === ']') {
      stack.pop();
      ended(i + 1);
    } else if (c === ',') {
      const top = stack.at(-1);
      if (top && top.close === '}') top.key = true;
    } else if (c === ':') {
      const top = stack.at(-1);
      if (top) top.key = false;
    } else if (!/\s/.test(c as string) && from < 0) from = i;
  }

  const closed = end >= 0;
  if (closed) cuts.push([end, '']);
  const partial = streaming && !closed;

  // The last cut that parses. A cut parses when the text up to it is JSON,
  // so the cuts that parse come first: the last of them is found by
  // halving.
  let low = 0;
  let high = cuts.length - 1;
  let value: unknown;
  let good = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const [at, close] = cuts[mid] as [number, string];
    const got = parse(text.slice(start, at) + close);
    if (got.ok) {
      good = mid;
      value = got.value;
      low = mid + 1;
    } else high = mid - 1;
  }

  const warnings: JsonWarning[] = [];
  if (good < cuts.length - 1 || (!closed && !streaming)) {
    const at = good < 0 ? start : (cuts[good] as [number, string])[0];
    const before = text.slice(0, at).split('\n');
    const line = before.length;
    const column = (before.at(-1) ?? '').length + 1;
    const invalid = good < cuts.length - 1;
    warnings.push({
      code: invalid ? 'invalid-json' : 'unfinished-json',
      severity: 'warning',
      message: invalid
        ? `The text is not JSON after line ${line}, column ${column}. What follows was left out.`
        : `The text ends before the document does, after line ${line}, column ${column}. What was not finished was left out.`,
      line,
      column,
    });
  }

  const { doc, notes } = coerceDoc(value ?? {});
  for (const n of notes)
    if (!(partial && WAITING.has(n.code)) && !(partial && isAddedList(n)))
      warnings.push(n);
  const more = good === cuts.length - 1 && partial;
  if (doc.nodes.length === 0 && (doc.groups ?? []).length === 0)
    return {
      status: 'empty',
      reason: 'empty',
      warnings,
      ...(more ? { partial: true as const } : {}),
    };
  return {
    status: 'ok',
    doc,
    warnings,
    ...(more ? { partial: true as const } : {}),
  };
}

/** A note that `nodes` or `edges` was missing, which only means it has not
 *  arrived yet. */
function isAddedList(n: CoerceNote): boolean {
  return n.code === 'added-field' && (n.path === 'nodes' || n.path === 'edges');
}

function parse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}
