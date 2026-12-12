/**
 * Element content in ops, read with coercion's field rules, so that an op
 * accepts and repairs exactly what `coerceDoc` would in a document.
 */

import { COERCE_META_KEY, keepIn, root } from '../coerce/coerce';
import type { Coercer, Field, Rec, Spec } from '../coerce/fields';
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
import { fitRuns } from '../coerce/runs';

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

/** A copy of `r` whose nested objects are copies too, so `keepIn` can merge
 *  into it without writing into the document. Arrays are only replaced by a
 *  merge, never written into, so they stay shared. */
function owned(r: Rec): Rec {
  const out: Rec = { ...r };
  for (const key of Object.keys(out)) {
    const v = out[key];
    if (isRec(v)) out[key] = owned(v);
  }
  return out;
}

/** Puts unknowns kept while reading into `el.meta` under coercion's reserved
 *  key. `el` is the caller's own, but its `meta` may still be the document's,
 *  so `keepIn` gets copies to write into. */
function keepUnknowns(el: Rec, overlay: Rec, f: Field): void {
  if (Object.keys(overlay).length === 0) return;
  if (isRec(el.meta)) {
    const meta: Rec = { ...el.meta };
    const prev = own(meta, COERCE_META_KEY);
    if (isRec(prev)) meta[COERCE_META_KEY] = owned(prev);
    el.meta = meta;
  }
  keepIn(el, overlay, f);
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
  const f = root(copy, path, overlay);
  const { spec, aliases, style } = SPECS[kind];
  const out = fields(normalize(raw, f, aliases, style), spec, f);
  settleRuns(out, kind, path, copy);
  keepUnknowns(out, overlay, f);
  return out;
}

/** Fits each label's runs on `el` to its label and puts them in their one
 *  form (`fitRuns`). */
export function settleRuns(
  el: Rec,
  kind: Kind,
  path: PropertyKey[],
  copy: JsonCopy
): void {
  fitRuns(el, kind, copy.notes, path);
}

/**
 * Takes out of `next.meta.$drawsmith` each list kept whole whose field `old`
 * had and `next` lost: a list removed by an update goes with the copy kept
 * beside it, so a release that reads the copy never puts back what was
 * removed (`lift.ts`). `next` is the caller's own; its meta is copied.
 */
export function dropKeptLists(old: Rec, next: Rec, kind: Kind): void {
  const meta = isRec(next.meta) ? next.meta : undefined;
  const kept = meta ? own(meta, COERCE_META_KEY) : undefined;
  if (!meta || !isRec(kept)) return;
  const { spec } = SPECS[kind];
  const gone = Object.keys(kept).filter(
    k =>
      (own(spec, k) as Coercer | undefined)?.list &&
      old[k] !== undefined &&
      next[k] === undefined
  );
  if (gone.length === 0) return;
  const left: Rec = {};
  for (const k of Object.keys(kept)) if (!gone.includes(k)) left[k] = kept[k];
  const out: Rec = { ...meta };
  if (Object.keys(left).length > 0) out[COERCE_META_KEY] = left;
  else delete out[COERCE_META_KEY];
  if (Object.keys(out).length > 0) next.meta = out;
  else delete next.meta;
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
  const f = root(copy, path, overlay);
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
