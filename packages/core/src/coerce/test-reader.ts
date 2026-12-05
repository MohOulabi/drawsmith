/* Test support: readers from other releases. An older release is this one
   with some fields and values it does not know yet; a newer one is this one
   with item fields it knows besides. Both are made by changing the field
   specs in place for the length of one call, which `coerceDoc` and the ops
   both read. Doc-level fields are forgotten by `coerceDoc` only: the ops
   read the document's fields through a copy of its spec. */

import type { Coercer, Spec } from './fields';
import {
  BRANCH,
  DOC,
  EDGE,
  EDGE_STYLE,
  GROUP,
  GROUP_STYLE,
  NODE,
  NODE_STYLE,
  POINT,
  TEXT_RUN,
  unknownValue,
} from './fields';

const SPECS: Record<string, Spec> = {
  doc: DOC,
  node: NODE,
  'node.style': NODE_STYLE,
  edge: EDGE,
  'edge.style': EDGE_STYLE,
  group: GROUP,
  'group.style': GROUP_STYLE,
  point: POINT,
  branch: BRANCH,
  run: TEXT_RUN,
};

/** How a reader differs from this release. Fields are named
 *  `<object>.<field>`, the object being a key of `SPECS`. */
export interface Reader {
  /** Fields it knows that this release does not, with their coercers. */
  learn?: Record<string, Coercer>;
  /** Fields of this release it does not know. */
  forget?: string[];
  /** Values of a closed list it does not know, by field. */
  forgetValues?: Record<string, unknown[]>;
}

function split(name: string): [Spec, string] {
  const dot = name.lastIndexOf('.');
  const spec = SPECS[name.slice(0, dot)];
  if (!spec) throw new Error(`No spec for ${name}`);
  return [spec, name.slice(dot + 1)];
}

/** Runs `fn` as `reader` would, then puts every spec back. */
export function asReader<T>(reader: Reader, fn: () => T): T {
  const undo: (() => void)[] = [];
  const set = (spec: Spec, key: string, c: Coercer | undefined): void => {
    const had = Object.hasOwn(spec, key);
    const old = spec[key] as Coercer;
    if (c) spec[key] = c;
    else delete spec[key];
    undo.push(() => {
      if (had) spec[key] = old;
      else delete spec[key];
    });
  };
  try {
    for (const [name, c] of Object.entries(reader.learn ?? {}))
      set(...split(name), c);
    for (const name of reader.forget ?? []) set(...split(name), undefined);
    for (const [name, values] of Object.entries(reader.forgetValues ?? {})) {
      const [spec, key] = split(name);
      const known = spec[key] as Coercer;
      const c: Coercer = (v, f) =>
        values.includes(v) ? unknownValue(f, v) : known(v, f);
      c.spec = known.spec;
      set(spec, key, c);
    }
    return fn();
  } finally {
    for (const u of undo.reverse()) u();
  }
}

/** A closed list of `values`, as the format's own are read. */
export function closedList(values: readonly unknown[]): Coercer {
  return (v, f) => (values.includes(v) ? v : unknownValue(f, v));
}
