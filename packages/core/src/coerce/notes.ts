import { formatPath, MAX_ISSUES } from '../schema/issues';

/** Stable codes for what `coerceDoc` changed. Tools may branch on these;
 *  messages may change. */
export const COERCE_CODES = [
  /** The input was not a document object, or could not be read; an empty
   *  document was returned in its place. */
  'invalid-input',
  /** `version` was missing and is now 1: the input was read as a version 1
   *  document in authoring form. */
  'added-version',
  /** `version` was present but not 1. The document was read as version 1 as
   *  far as it goes, and the original value is kept under `meta`. */
  'unsupported-version',
  /** A required field was missing and was added (`nodes`, `edges`, a
   *  fragment branch's `label`). */
  'added-field',
  /** A common mistake was read as what it clearly meant: a number written as
   *  a string, `source` for `from`, `nodes` as an object keyed by id, an edge
   *  written as `"a -> b"`, a style field outside `style`, and so on. */
  'converted',
  /** A field this release does not know was moved under `meta`. Inside a
   *  list item, the whole list as written was kept there. */
  'kept-unknown-field',
  /** A value this release does not know in a closed list (a shape, an
   *  arrowhead) was moved under `meta`; the field now takes its default.
   *  Inside a list item, the whole list as written was kept there. */
  'kept-unknown-value',
  /** A field, value, list or edge that an older release kept under
   *  `meta.$drawsmith` is one this release reads, and was put back where it
   *  was. The path is where it was kept. */
  'lifted-kept-value',
  /** A value kept under `meta.$drawsmith` had gone stale and was dropped:
   *  the element has its own value of the field, the list it was kept beside
   *  has been changed, or a kept edge names an element that is gone. */
  'dropped-kept-value',
  /** A value of the wrong type, form or range was left out; the field now
   *  takes its default. */
  'dropped-value',
  /** Text longer than the format allows was cut to the limit. */
  'truncated',
  /** An entry of `nodes`, `edges` or `groups` that is not an element was
   *  left out. */
  'dropped-element',
  /** An edge without a usable end, or whose end names no node or group, was
   *  left out. When the end names an edge, the edge is kept under the
   *  document's `meta.$drawsmith.edges`, for a release where an edge may end
   *  on an edge. */
  'dropped-edge',
  /** A `group`, `lifeline` or `lifelineTo` that names nothing suitable was
   *  left out. */
  'dropped-reference',
  /** Group nesting looped back on itself; one group's `group` was left out
   *  to break the loop. */
  'broke-group-cycle',
  /** A node had only one usable coordinate; both were left out, so layout
   *  places the node. */
  'dropped-position',
  /** A group had some but not all of `x`, `y`, `w` and `h`; they were left
   *  out, so the frame fits its members. */
  'dropped-bounds',
  /** A message range was incomplete or ended before it started, and was left
   *  out. */
  'dropped-range',
  /** An element without a usable id was given a new one. */
  'minted-id',
  /** An element whose id was already taken was given a suffixed one. */
  'renamed-id',
  /** Part of a `meta` value or of a kept value was not plain JSON, nested too
   *  deep, or too large, and was replaced or left out. */
  'repaired-meta',
  /** A label's runs did not spell the label: they were fitted to it by the
   *  text the two still share, or left out when they share none. */
  'refitted-runs',
  /** A `__proto__` key was left out. */
  'dropped-forbidden-key',
  /** More notes were produced than are reported. */
  'too-many-notes',
] as const;

/** A stable note code. */
export type CoerceCode = (typeof COERCE_CODES)[number];

/** One thing `coerceDoc` changed. */
export interface CoerceNote {
  /** Where, as a path into the input: `nodes[3].shape`, `edges.e1.from`.
   *  Empty for the document itself. */
  path: string;
  /** What kind of change it was. Stable across versions. */
  code: CoerceCode;
  /** `warning` when something written is left out, cut, kept unread or
   *  guessed; `info` when the document says what the input meant (a
   *  number read from a string, a new id, a version added). Each code has
   *  one severity. */
  severity: 'warning' | 'info';
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** The codes whose notes are `info`: the document written says what the
 *  input meant, and nothing it held that is drawn was lost. Every other
 *  code is a `warning`. */
const INFO_CODES: ReadonlySet<CoerceCode> = new Set<CoerceCode>([
  'added-version',
  'added-field',
  'converted',
  'lifted-kept-value',
  'dropped-kept-value',
  'minted-id',
  'renamed-id',
  'repaired-meta',
  'dropped-forbidden-key',
]);

/** The severity of a note of `code`. */
export function coerceSeverity(code: CoerceCode): 'warning' | 'info' {
  return INFO_CODES.has(code) ? 'info' : 'warning';
}

/** The note list being built, capped at `MAX_ISSUES` like `validateDoc`. */
export interface Notes {
  list: CoerceNote[];
  more: number;
}

/** Records a note, or counts it once the list is full. */
export function note(
  notes: Notes,
  path: readonly PropertyKey[],
  code: CoerceCode,
  message: string
): void {
  if (notes.list.length < MAX_ISSUES)
    notes.list.push({
      path: formatPath(path),
      code,
      severity: coerceSeverity(code),
      message,
    });
  else notes.more++;
}

/** Adds notes gathered apart, such as those of a kept edge put back. */
export function addNotes(notes: Notes, from: Notes): void {
  for (const n of from.list)
    if (notes.list.length < MAX_ISSUES) notes.list.push(n);
    else notes.more++;
  notes.more += from.more;
}

/** The notes, with one final `too-many-notes` when some were not kept. */
export function finishNotes(notes: Notes): CoerceNote[] {
  if (notes.more > 0)
    notes.list.push({
      path: '',
      code: 'too-many-notes',
      severity: 'warning',
      message: `${notes.more} more note${notes.more === 1 ? '' : 's'} not shown.`,
    });
  return notes.list;
}

/** A short description of a value for messages. */
export function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'string')
    return value.length > 40
      ? `${JSON.stringify(value.slice(0, 40))}...`
      : JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}
