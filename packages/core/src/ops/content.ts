/**
 * Element content in ops, read with coercion's field rules, so that an op
 * accepts and repairs exactly what `coerceDoc` would in a document.
 */

import { COERCE_META_KEY } from '../coerce/coerce';
import type { Field, Rec, Spec } from '../coerce/fields';
import {
  DOC,
  EDGE,
  EDGE_ALIASES,
  EDGE_STYLE,
  fields,
  GROUP,
  GROUP_ALIASES,
  GROUP_STYLE,
  isRec,
  NODE,
  NODE_ALIASES,
  NODE_STYLE,
  normalize,
  own,
} from '../coerce/fields';
import type { JsonCopy } from '../coerce/json';
import { toJson } from '../coerce/json';
import { note } from '../coerce/notes';

export type Kind = 'node' | 'group' | 'edge';

interface KindSpec {
  spec: Spec;
  aliases: Record<string, string> | undefined;
  style: Spec | undefined;
}

const DOC_FIELDS: Spec = { ...DOC };
delete DOC_FIELDS.version;
delete DOC_FIELDS.nodes;
delete DOC_FIELDS.edges;
delete DOC_FIELDS.groups;

export const SPECS: Record<Kind | 'doc', KindSpec> = {
  node: { spec: NODE, aliases: NODE_ALIASES, style: NODE_STYLE },
  group: { spec: GROUP, aliases: GROUP_ALIASES, style: GROUP_STYLE },
  edge: { spec: EDGE, aliases: EDGE_ALIASES, style: EDGE_STYLE },
  doc: { spec: DOC_FIELDS, aliases: undefined, style: undefined },
};

/** A field context like coercion's, keeping unknowns in `overlay`. */
function context(copy: JsonCopy, path: PropertyKey[], overlay: Rec): Field {
  return {
    copy,
    path,
    rel: [],
    keep(rel, value, at) {
      const v = toJson(value, rel.length + 1, [...at], copy);
      if (v === undefined) return;
      let into = overlay;
      for (const key of rel.slice(0, -1)) {
        let next = own(into, key);
        if (!isRec(next)) {
          next = {};
          into[key] = next;
        }
        into = next as Rec;
      }
      into[rel[rel.length - 1] as string] = v;
    },
  };
}

/** `a` with `b` merged in, deeply, without changing either. */
function merged(a: Rec, b: Rec): Rec {
  const out: Rec = { ...a };
  for (const key of Object.keys(b)) {
    const x = own(out, key);
    const y = b[key];
    out[key] = isRec(x) && isRec(y) ? merged(x, y) : y;
  }
  return out;
}

/** Puts unknowns kept while reading into `el.meta`, under coercion's
 *  reserved key, without changing the meta object `el` had. */
function keepUnknowns(el: Rec, overlay: Rec, f: Field): void {
  if (Object.keys(overlay).length === 0) return;
  const meta: Rec = isRec(el.meta) ? { ...el.meta } : {};
  const prev = own(meta, COERCE_META_KEY);
  if (prev !== undefined && !isRec(prev)) {
    note(
      f.copy.notes,
      [...f.path, 'meta', COERCE_META_KEY],
      'dropped-value',
      `meta.${COERCE_META_KEY} is reserved for values this release cannot read, but holds something else; those values could not be kept.`
    );
    return;
  }
  meta[COERCE_META_KEY] = prev === undefined ? overlay : merged(prev, overlay);
  el.meta = meta;
}

/** Reads the content of a new or replaced element. Its references are left
 *  as given, for the caller to check against the document. */
export function readElement(
  kind: Kind,
  raw: Rec,
  path: PropertyKey[],
  copy: JsonCopy
): Rec {
  const overlay: Rec = {};
  const f = context(copy, path, overlay);
  const { spec, aliases, style } = SPECS[kind];
  const out = fields(normalize(raw, f, aliases, style), spec, f);
  keepUnknowns(out, overlay, f);
  return out;
}

/** True for the fields whose objects `set` merges into rather than
 *  replaces. */
export function mergesInto(key: string): boolean {
  return key === 'style' || key === 'meta';
}

/** Removes `key` from a copy of `o`, keeping the order of the rest. */
export function without(o: Rec, key: string): Rec {
  const out: Rec = {};
  for (const k of Object.keys(o)) if (k !== key) out[k] = o[k];
  return out;
}

/** Clears one field, or one field inside `style` or `meta`, of `el` (a copy
 *  the caller owns). A `style` or `meta` left empty goes too. */
export function unsetPath(el: Rec, path: string): void {
  const dot = path.indexOf('.');
  if (dot < 0) {
    delete el[path];
    return;
  }
  const head = path.slice(0, dot);
  const inner = own(el, head);
  if (!isRec(inner)) return;
  const rest = without(inner, path.slice(dot + 1));
  if (Object.keys(rest).length === 0) delete el[head];
  else el[head] = rest;
}

/**
 * Applies a `set` to `el` (a copy the caller owns): each value is read with
 * the field's coercer, `style` and `meta` merge one level, `null` clears, and
 * a value the coercer leaves out clears the field so its default applies.
 * Unknown fields go under `meta.$drawsmith`.
 */
export function applySet(
  kind: Kind | 'doc',
  el: Rec,
  raw: Rec,
  path: PropertyKey[],
  copy: JsonCopy
): void {
  const overlay: Rec = {};
  const f = context(copy, path, overlay);
  const { spec, aliases, style } = SPECS[kind];
  const given = normalize(raw, f, aliases, style);
  const values: Rec = {};
  for (const key of Object.keys(given)) {
    const v = given[key];
    if (v === null) {
      delete el[key];
      continue;
    }
    if (key === 'style' && isRec(v)) {
      // Nulls inside a style patch clear those style fields.
      const kept: Rec = {};
      for (const k of Object.keys(v))
        if (v[k] === null) unsetPath(el, `style.${k}`);
        else kept[k] = v[k];
      if (Object.keys(v).length === 0 || Object.keys(kept).length > 0)
        values[key] = kept;
    } else values[key] = v;
  }
  const read = fields(values, spec, f);
  for (const key of Object.keys(values)) {
    if (!Object.hasOwn(spec, key)) continue;
    const v = own(read, key);
    const old = own(el, key);
    if (mergesInto(key)) {
      // A style or meta that is not an object was left out with a note;
      // there is nothing to merge, so the old one stays.
      if (!isRec(v)) continue;
      const base: Rec = isRec(old) ? { ...old } : {};
      const patch = values[key] as Rec;
      for (const k of Object.keys(patch))
        if (Object.hasOwn(v, k)) base[k] = v[k];
        else delete base[k];
      // An explicit empty object is written as given; one emptied by values
      // that could not be used is not.
      if (Object.keys(base).length > 0 || Object.keys(patch).length === 0)
        el[key] = base;
      else delete el[key];
    } else if (v === undefined) delete el[key];
    else el[key] = v;
  }
  keepUnknowns(el, overlay, f);
}
