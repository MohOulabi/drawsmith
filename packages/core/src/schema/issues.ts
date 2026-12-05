/** Stable issue codes. Tools may branch on these; messages may change. */
export const ISSUE_CODES = [
  /** The value has the wrong JSON type. */
  'invalid-type',
  /** A required field is missing. */
  'required',
  /** A field the schema does not know. Host data belongs in `meta`; a field
   *  from a newer 1.x release is kept by `coerceDoc` instead. */
  'unknown-key',
  /** Not one of the allowed values. */
  'invalid-value',
  /** `version` is not 1. */
  'unsupported-version',
  /** Not a palette key or a hex colour. */
  'invalid-color',
  /** Not a built-in shape or `custom:<name>`. */
  'invalid-shape',
  /** Not a built-in layout or `custom:<name>`. */
  'invalid-layout',
  /** Not a built-in kind or `custom:<name>`. */
  'invalid-kind',
  /** Not a font key or a plain font family name. */
  'invalid-font',
  /** Not an icon key. */
  'invalid-icon',
  /** Not an allowed link. */
  'invalid-link',
  /** Not a side or a plain port name. */
  'invalid-port',
  /** A number below its minimum, or a string or array shorter than allowed. */
  'too-small',
  /** A number above its maximum, or a string or array longer than allowed. */
  'too-big',
  /** Two elements share an id. Ids are unique across nodes, groups and
   *  edges. */
  'duplicate-id',
  /** A reference names an id that does not exist. */
  'unknown-reference',
  /** A reference names an element of the wrong kind (an edge ending on an
   *  edge, a node's group naming a node, a lifeline that is not one). */
  'wrong-reference',
  /** Group nesting through `group` loops back on itself. */
  'group-cycle',
  /** A node has `x` without `y`, or `y` without `x`. */
  'incomplete-position',
  /** A group has some of `x`, `y`, `w` and `h` but not all four. */
  'incomplete-bounds',
  /** A message range ends before it starts. */
  'invalid-range',
  /** A label's runs are not in their one form: their texts joined differ
   *  from the label, two neighbours look the same, a run starts on a mark
   *  or a joiner, no run looks other than its element, or one run covers a
   *  node's label or a group's title with a look its style says. */
  'invalid-runs',
  /** A `meta` value that is not plain JSON (a function, `undefined`, a class
   *  instance, a non-finite number, a cycle). */
  'invalid-meta',
  /** The key `__proto__`, refused anywhere in the document. */
  'forbidden-key',
  /** `meta` nested deeper than the limit. */
  'too-deep',
  /** More issues were found than are reported. */
  'too-many-issues',
  /** The input could not be read at all (for example a throwing getter). */
  'invalid-input',
] as const;

/** A stable issue code. */
export type IssueCode = (typeof ISSUE_CODES)[number];

/** One problem found in a document. */
export interface Issue {
  /** Where the problem is, as a JavaScript-style path from the document root:
   *  `nodes[3].style.color`, `meta["odd key"]`. Empty for the root itself. */
  path: string;
  /** What kind of problem it is. Stable across versions. */
  code: IssueCode;
  /** A sentence for people. Not stable. */
  message: string;
}

const CODE_SET: ReadonlySet<string> = new Set<string>(ISSUE_CODES);

/** True when `value` is one of the stable issue codes. */
export function isIssueCode(value: unknown): value is IssueCode {
  return typeof value === 'string' && CODE_SET.has(value);
}

const IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Formats a path array as `nodes[3].style.color`. */
export function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const part of path) {
    if (typeof part === 'number') out += `[${part}]`;
    else {
      const key = String(part);
      if (IDENT_RE.test(key)) out += out ? `.${key}` : key;
      else out += `[${JSON.stringify(key)}]`;
    }
  }
  return out;
}

/** The most issues `validateDoc` reports; the rest are counted in one final
 *  `too-many-issues` issue. */
export const MAX_ISSUES = 200;
