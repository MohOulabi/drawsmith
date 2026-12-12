/**
 * Field by field repair. Each field of the format has a coercer: a function
 * that takes whatever the input holds there and returns the value to write,
 * or undefined to leave the field out, noting anything it changed. The specs
 * at the end list the coercers for every object of the format, and must
 * accept exactly what the schema in `../schema/schemas.ts` accepts: the
 * round-trip tests hold them to it.
 */

import {
  ALIGNS,
  ARROW_HEADS,
  BUILTIN_KINDS,
  BUILTIN_LAYOUTS,
  BUILTIN_SHAPES,
  DASH_STYLES,
  DIRECTIONS,
  EDGE_JUMPS,
  EDGE_VARIANTS,
  FONT_KEYS,
  FONT_WEIGHTS,
  GRADIENT_DIRECTIONS,
  GROUP_LAYOUTS,
  ICON_PLACES,
  isSide,
  LIMITS,
  LOOP_SIDES,
  MESSAGE_TYPES,
  NOTE_SIDES,
  PALETTE_KEYS,
  RAIL_STYLES,
  ROUTINGS,
  STACK_AXES,
  VALIGNS,
} from '../model/constants';
import {
  CUSTOM_NAME_RE,
  DOC_ICON_ID_RE,
  FONT_FAMILY_RE,
  HEX_COLOR_RE,
  ICON_PATH_RE,
  ICON_RE,
  NOTATION_RE,
  PORT_NAME_RE,
  SHADOW_RE,
} from '../schema/patterns';
import type { JsonCopy } from './json';
import { jsonCopy, toJson } from './json';
import { isUsableLink } from './link';
import type { CoerceCode } from './notes';
import { describe, note } from './notes';

/** A plain record read from the input. */
export type Rec = Record<string, unknown>;

/** Where a coercer is working. */
export interface Field {
  copy: JsonCopy;
  /** Path of the value in the input, for notes. */
  path: PropertyKey[];
  /** Path below the element, where unknown fields and values are kept.
   *  Inside a list item it is relative to the item, and `keep` only marks the
   *  list, which is then kept whole. */
  rel: string[];
  /** Keeps a value under the element's reserved `meta` key. */
  keep: (rel: string[], value: unknown, path: PropertyKey[]) => void;
}

/** Turns an input value into the value to write, or undefined to leave the
 *  field out. An object's coercer carries the spec of its fields and a
 *  list's says so, for lifting kept values back (`lift.ts`). */
export interface Coercer {
  (value: unknown, f: Field): unknown;
  spec?: Spec;
  list?: true;
}

/** The coercers for each known key of one object of the format. */
export type Spec = Record<string, Coercer>;

/** True for an object that is not an array and not a class instance. */
export function isRec(value: unknown): value is Rec {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** An own property, never an inherited one. */
export function own(o: Rec, key: string): unknown {
  return Object.hasOwn(o, key) ? o[key] : undefined;
}

/** Notes a change at the field. */
export function tell(f: Field, code: CoerceCode, message: string): void {
  note(f.copy.notes, f.path, code, message);
}

function drop(f: Field, message: string): undefined {
  tell(f, 'dropped-value', `${message} Left out.`);
  return undefined;
}

/** A value from a closed list this release does not know: the field takes
 *  its default and the value is kept for a release that knows it. Exported
 *  for the tests' older reader. */
export function unknownValue(f: Field, value: unknown): undefined {
  f.keep(f.rel, value, f.path);
  tell(
    f,
    'kept-unknown-value',
    `${describe(value)} is not a value this release knows; kept under meta, and the default applies.`
  );
  return undefined;
}

/** `s` cut to `max` UTF-16 units, without splitting a surrogate pair. */
export function cut(s: string, max: number): string {
  const code = s.charCodeAt(max - 1);
  return s.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}

const NUMBER_RE = /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/;

/** A number written as a string, read as the number. */
function numeric(value: unknown, f: Field): unknown {
  if (typeof value === 'string' && value.length < 40 && NUMBER_RE.test(value)) {
    tell(f, 'converted', `Read the string ${describe(value)} as a number.`);
    return Number(value);
  }
  return value;
}

const EXCLUSIVE = 1;
const INTEGER = 2;

/** A finite number from `min` to `max`. */
function num(min: number, max: number, flags = 0): Coercer {
  return (value, f) => {
    const x = numeric(value, f);
    if (typeof x !== 'number')
      return drop(f, `Expected a number, got ${describe(value)}.`);
    if (!Number.isFinite(x)) return drop(f, `${x} is not a usable number.`);
    if (flags & INTEGER && !Number.isInteger(x))
      return drop(f, `Expected a whole number, got ${x}.`);
    if (flags & EXCLUSIVE ? x <= min : x < min)
      return drop(
        f,
        `${x} is below the ${flags & EXCLUSIVE ? 'exclusive ' : ''}minimum ${min}.`
      );
    if (x > max) return drop(f, `${x} is above the maximum ${max}.`);
    return x;
  };
}

/** Text up to `LIMITS.textLength`; a number is written as text. */
export function text(value: unknown, f: Field): string | undefined {
  let s = value;
  if (typeof s === 'number' && Number.isFinite(s)) {
    s = String(s);
    tell(f, 'converted', `Read the number ${s} as text.`);
  }
  if (typeof s !== 'string')
    return drop(f, `Expected text, got ${describe(value)}.`);
  if (s.length <= LIMITS.textLength) return s;
  tell(
    f,
    'truncated',
    `Text of ${s.length} characters cut to ${LIMITS.textLength}.`
  );
  return cut(s, LIMITS.textLength);
}

function bool(value: unknown, f: Field): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') {
    tell(f, 'converted', `Read the string ${describe(value)} as a boolean.`);
    return value === 'true';
  }
  return drop(f, `Expected true or false, got ${describe(value)}.`);
}

/** One of a closed list; `aliases` maps common misspellings to values. */
function oneOf(
  values: readonly unknown[],
  aliases?: Record<string, unknown>
): Coercer {
  return (value, f) => {
    if (values.includes(value)) return value;
    if (aliases && typeof value === 'string' && Object.hasOwn(aliases, value)) {
      tell(
        f,
        'converted',
        `Read ${describe(value)} as ${describe(aliases[value])}.`
      );
      return aliases[value];
    }
    return typeof value === 'string' || typeof value === 'number'
      ? unknownValue(f, value)
      : drop(f, `Expected one of a fixed list, got ${describe(value)}.`);
  };
}

/** A built-in name or `custom:<name>`. */
function named(values: readonly string[]): Coercer {
  return (value, f) => {
    if (typeof value !== 'string')
      return drop(f, `Expected a name, got ${describe(value)}.`);
    return values.includes(value) || CUSTOM_NAME_RE.test(value)
      ? value
      : unknownValue(f, value);
  };
}

function color(value: unknown, f: Field): unknown {
  if (typeof value !== 'string')
    return drop(f, `Expected a colour, got ${describe(value)}.`);
  return (PALETTE_KEYS as readonly string[]).includes(value) ||
    HEX_COLOR_RE.test(value)
    ? value
    : unknownValue(f, value);
}

/** A string of at most `max` units matching `re`, or one of `values`. */
function pattern(re: RegExp, max: number, values: readonly string[] = []) {
  return (value: unknown, f: Field): unknown =>
    typeof value === 'string' &&
    (values.includes(value) || (value.length <= max && re.test(value)))
      ? value
      : drop(f, `${describe(value)} is not in the allowed form.`);
}

function port(value: unknown, f: Field): unknown {
  if (
    typeof value === 'string' &&
    (isSide(value) ||
      (value.length <= LIMITS.portNameLength && PORT_NAME_RE.test(value)))
  )
    return value;
  return drop(
    f,
    value === 'auto' || value === ''
      ? `A port of ${describe(value)} means the router picks.`
      : `${describe(value)} is not a side or a port name; the router picks.`
  );
}

/** An id or a reference: any non-empty string, or a number written as text.
 *  Length and resolution are dealt with once every element is read. */
export function ref(value: unknown, f: Field): string | undefined {
  if (typeof value === 'string' && value !== '') return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    tell(f, 'converted', `Read the number ${value} as the id "${value}".`);
    return String(value);
  }
  return drop(f, `Expected an id, got ${describe(value)}.`);
}

/** An element's own id: as `ref`, but without a note for an unusable one,
 *  since minting a new id notes it. */
function id(value: unknown, f: Field): string | undefined {
  return (typeof value === 'string' && value !== '') ||
    typeof value === 'number'
    ? ref(value, f)
    : undefined;
}

/** Host data, copied as plain JSON. */
export function meta(value: unknown, f: Field): unknown {
  if (!isRec(value))
    return drop(f, `Expected an object for meta, got ${describe(value)}.`);
  return toJson(value, 0, [...f.path], f.copy);
}

/**
 * Reads the fields of `src` with `spec`. Unknown keys are kept under the
 * element's reserved `meta` key (inside a list, the list is kept). A field whose
 * value cannot even be read (a throwing getter) is left out.
 */
export function fields(src: Rec, spec: Spec, f: Field): Rec {
  const out: Rec = {};
  for (const key of Object.keys(src)) {
    const path = [...f.path, key];
    if (key === '__proto__') {
      note(f.copy.notes, path, 'dropped-forbidden-key', 'Left out.');
      continue;
    }
    const rel = [...f.rel, key];
    const at: Field = { ...f, path, rel };
    try {
      const value = src[key];
      if (Object.hasOwn(spec, key)) {
        const v = (spec[key] as Coercer)(value, at);
        if (v !== undefined) out[key] = v;
      } else {
        f.keep(rel, value, path);
        tell(
          at,
          'kept-unknown-field',
          `"${key}" is not a field this release knows; kept under meta.`
        );
      }
    } catch {
      f.copy.onPath.clear();
      drop(at, 'The value could not be read.');
    }
  }
  return out;
}

/**
 * Applies aliases (`source` for `from`) and moves style fields written on the
 * element itself into `style`, keeping key order. A key whose proper name is
 * also present stays where it is, as an unknown field.
 */
export function normalize(
  src: Rec,
  f: Field,
  aliases?: Record<string, string>,
  styleSpec?: Spec
): Rec {
  if (!aliases && !styleSpec) return src;
  const out: Rec = {};
  const values: Rec = {};
  const keys: string[] = [];
  for (const key of Object.keys(src)) {
    const at = [...f.path, key];
    if (key === '__proto__') {
      note(f.copy.notes, at, 'dropped-forbidden-key', 'Left out.');
      continue;
    }
    try {
      values[key] = src[key];
      keys.push(key);
    } catch {
      note(
        f.copy.notes,
        at,
        'dropped-value',
        'The value could not be read. Left out.'
      );
    }
  }
  const style = own(values, 'style');
  let hoisted: Rec | undefined;
  for (const key of keys) {
    const value = values[key];
    const to =
      aliases && Object.hasOwn(aliases, key) ? aliases[key] : undefined;
    const at = [...f.path, key];
    if (to && !Object.hasOwn(values, to) && !Object.hasOwn(out, to)) {
      out[to] = value;
      note(f.copy.notes, at, 'converted', `Read "${key}" as "${to}".`);
    } else if (
      styleSpec &&
      Object.hasOwn(styleSpec, key) &&
      !(isRec(style) && Object.hasOwn(style, key))
    ) {
      hoisted ??= {};
      hoisted[key] = value;
      note(f.copy.notes, at, 'converted', `Moved "${key}" into style.`);
    } else out[key] = value;
  }
  if (hoisted) {
    if (style !== undefined && !isRec(style))
      note(
        f.copy.notes,
        [...f.path, 'style'],
        'dropped-value',
        `Expected an object for style, got ${describe(style)}. Left out.`
      );
    const merged: Rec = {};
    if (isRec(style))
      for (const key of Object.keys(style))
        if (key !== '__proto__') merged[key] = style[key];
    for (const key of Object.keys(hoisted)) merged[key] = hoisted[key];
    out.style = merged;
  }
  return out;
}

/** A nested object read with `spec`. `finish` may reject the result. */
function object(
  spec: Spec,
  aliases?: Record<string, string>,
  finish?: (out: Rec, f: Field) => Rec | undefined
): Coercer {
  const read: Coercer = (value, f) => {
    if (!isRec(value))
      return drop(f, `Expected an object, got ${describe(value)}.`);
    const out = fields(normalize(value, f, aliases), spec, f);
    return finish ? finish(out, f) : out;
  };
  read.spec = spec;
  return read;
}

/**
 * True when `value`, written as `meta` would hold it, still has something
 * `item` does not know. What only a JavaScript caller can pass (`undefined`,
 * a class instance) is not written, so a list whose only unknowns are such
 * values is not kept: kept, it would be put back by the next read.
 */
function keepsUnknown(value: unknown[], item: Coercer, f: Field): boolean {
  const copy = jsonCopy({ list: [], more: 0 });
  const json = toJson(value, f.rel.length + 1, [], copy);
  if (!Array.isArray(json)) return false;
  let lost = false;
  const keep = (): void => {
    lost = true;
  };
  for (let i = 0; i < json.length && !lost; i++)
    item(json[i], { copy, path: [i], rel: [], keep });
  return lost;
}

/**
 * A list of `item`; entries that cannot be repaired are left out. When an
 * entry holds a field or a value this release does not know, the whole list
 * is kept as written under the element's reserved `meta` key, once, beside
 * the known parts read here, so a release that knows them can put the list
 * back while the known parts still match.
 */
function list(item: Coercer): Coercer {
  const read: Coercer = (value, f) => {
    if (!Array.isArray(value))
      return drop(f, `Expected a list, got ${describe(value)}.`);
    let lost = false;
    const keep = (): void => {
      lost = true;
    };
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const v = item(value[i], { ...f, path: [...f.path, i], rel: [], keep });
      if (v !== undefined) out.push(v);
    }
    if (lost && keepsUnknown(value, item, f)) f.keep(f.rel, value, f.path);
    return out;
  };
  read.list = true;
  return read;
}

/** Rejects an object that lacks one of `keys`. */
function needs(...keys: string[]) {
  return (out: Rec, f: Field): Rec | undefined =>
    keys.every(k => out[k] !== undefined)
      ? out
      : drop(f, `It needs ${keys.join(' and ')}.`);
}

// ----------------------------------------------------------------- specs ---

const coordinate = num(-LIMITS.coordinate, LIMITS.coordinate);
const size = num(0, LIMITS.size, EXCLUSIVE);
const inset = num(0, LIMITS.inset);
const index = num(0, LIMITS.messageIndex, INTEGER);
/** A share of the whole, from 0 to 1: how far along something, or how
 *  opaque. */
const fraction = num(0, 1);
const fontSize = num(0, LIMITS.fontSize, EXCLUSIVE);
const fontWeight = oneOf(FONT_WEIGHTS, {
  normal: 400,
  bold: 700,
  '400': 400,
  '500': 500,
  '600': 600,
  '700': 700,
});
const font = pattern(FONT_FAMILY_RE, Number.POSITIVE_INFINITY, FONT_KEYS);
const arrowHead = oneOf(ARROW_HEADS);
const shadow = pattern(SHADOW_RE, LIMITS.shadowNameLength);

const PADDING: Spec = { t: inset, r: inset, b: inset, l: inset };
const paddingObject = object(PADDING, {
  top: 't',
  right: 'r',
  bottom: 'b',
  left: 'l',
});

function padding(value: unknown, f: Field): unknown {
  return isRec(value) ? paddingObject(value, f) : inset(value, f);
}
padding.spec = PADDING;

/** The fields of `NodeStyle`. */
export const NODE_STYLE: Spec = {
  color,
  fill: color,
  gradient: color,
  gradientDirection: oneOf(GRADIENT_DIRECTIONS),
  textColor: color,
  strokeWidth: num(0, LIMITS.strokeWidth),
  dash: bool,
  dashStyle: oneOf(DASH_STYLES),
  radius: inset,
  opacity: fraction,
  shadow,
  padding,
  align: oneOf(ALIGNS),
  valign: oneOf(VALIGNS),
  font,
  fontSize,
  fontWeight,
  italic: bool,
  underline: bool,
  strikethrough: bool,
  iconColor: color,
  iconSize: num(0, LIMITS.inset, EXCLUSIVE),
  iconGap: inset,
  iconPlace: oneOf(ICON_PLACES),
};

/** The fields of `EdgeStyle`. */
export const EDGE_STYLE: Spec = {
  color,
  strokeWidth: num(0, LIMITS.strokeWidth, EXCLUSIVE),
  opacity: fraction,
  textColor: color,
  labelFill: color,
  jumps: oneOf(EDGE_JUMPS),
  font,
  fontSize,
  fontWeight,
  italic: bool,
  underline: bool,
  strikethrough: bool,
};

/** The fields of `GroupStyle`. */
export const GROUP_STYLE: Spec = {
  color,
  fill: color,
  gradient: color,
  gradientDirection: oneOf(GRADIENT_DIRECTIONS),
  textColor: color,
  strokeWidth: num(0, LIMITS.strokeWidth),
  dash: bool,
  dashStyle: oneOf(DASH_STYLES),
  padding,
  radius: inset,
  opacity: fraction,
  shadow,
  header: bool,
  rail: oneOf(RAIL_STYLES),
  font,
  fontSize,
  fontWeight,
  italic: bool,
  underline: bool,
  strikethrough: bool,
};

function messageRange(out: Rec, f: Field): Rec | undefined {
  if (
    typeof out.from === 'number' &&
    typeof out.to === 'number' &&
    out.to >= out.from
  )
    return out;
  tell(
    f,
    'dropped-range',
    'A message range needs from and to, and must not end before it starts. Left out.'
  );
  return undefined;
}

/** The fields of a fragment's `FragmentBranch`. */
export const BRANCH: Spec = { at: index, label: text };
const branchObject = object(BRANCH, undefined, needs('at'));

function branch(value: unknown, f: Field): unknown {
  const out = branchObject(value, f) as Rec | undefined;
  if (out && out.label === undefined) {
    out.label = '';
    tell(f, 'added-field', 'A branch needs a label; wrote "".');
  }
  return out;
}

/** The fields of a waypoint. */
export const POINT: Spec = { x: coordinate, y: coordinate };
const point = object(POINT, undefined, needs('x', 'y'));

function waypoint(value: unknown, f: Field): unknown {
  if (Array.isArray(value) && value.length === 2) {
    tell(f, 'converted', 'Read the pair as {x, y}.');
    return point({ x: value[0], y: value[1] }, f);
  }
  return point(value, f);
}

const rows = list(list(text));

function compartments(value: unknown, f: Field): unknown {
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(v => typeof v === 'string' || typeof v === 'number')
  ) {
    tell(f, 'converted', 'Read a list of rows as one compartment.');
    return rows([value], f);
  }
  return rows(value, f);
}

/** An angle in degrees, brought into 0 up to but not 360: `-90` is read
 *  as `270` and `450` as `90`, to 0.01. One that comes to a whole number
 *  of turns is left out, since absence means not turned. An angle already
 *  in range is kept as written. */
function angle(value: unknown, f: Field): unknown {
  const x = num(-36_000, 36_000)(value, f);
  if (typeof x !== 'number' || (x >= 0 && x < 360)) return x;
  /* `normalAngle` in `geometry/angle.ts`, written out: the main entry may
     share no module with the diagram index, which loads that one. A test
     holds the two equal. */
  const turns = Math.round((((x % 360) + 360) % 360) * 100) / 100;
  const a = turns >= 360 ? 0 : turns + 0;
  if (a === 0) {
    tell(f, 'converted', `Read ${x} degrees as no turn. Left out.`);
    return undefined;
  }
  tell(f, 'converted', `Read ${x} degrees as ${a}.`);
  return a;
}

/** A link a page may open, by the one guard `isUsableLink`. */
function link(value: unknown, f: Field): unknown {
  return typeof value === 'string' && isUsableLink(value)
    ? value
    : drop(f, `${describe(value)} is not in the allowed form.`);
}

/** The fields of a `TextRun`. */
export const TEXT_RUN: Spec = {
  text: (value, f) =>
    typeof value === 'string'
      ? value
      : drop(f, `Expected text, got ${describe(value)}.`),
  fontWeight,
  italic: bool,
  underline: bool,
  strikethrough: bool,
  textColor: color,
  fontScale: num(LIMITS.fontScaleMin, LIMITS.fontScaleMax),
  font,
  link,
};

const runObject = object(TEXT_RUN, { color: 'textColor' }, needs('text'));

/** One run. `bold` is read as the weight it names. */
function run(value: unknown, f: Field): unknown {
  if (isRec(value) && Object.hasOwn(value, 'bold')) {
    const { bold, ...rest } = value;
    tell(
      { ...f, path: [...f.path, 'bold'] },
      'converted',
      `Read "bold": ${describe(bold)} as a font weight.`
    );
    if (bold === true && rest.fontWeight === undefined) rest.fontWeight = 700;
    return runObject(rest, f);
  }
  return runObject(value, f);
}

/** A label's runs. How they fit the label is settled once the element is
 *  read (`runs.ts`). */
const textRuns = list(run);

/** Labels written as `text` or `title`, the commonest slips. */
const LABEL_ALIASES: Record<string, string> = { text: 'label', title: 'label' };

/** The fields of `DiagramNode`. */
export const NODE: Spec = {
  id,
  label: text,
  labelRuns: textRuns,
  shape: named(BUILTIN_SHAPES),
  x: coordinate,
  y: coordinate,
  w: size,
  h: size,
  angle,
  flipX: bool,
  flipY: bool,
  group: ref,
  style: object(NODE_STYLE),
  icon: pattern(ICON_RE, Number.POSITIVE_INFINITY),
  compartments,
  stereotype: text,
  name: text,
  link,
  hidden: bool,
  locked: bool,
  backdrop: bool,
  collapsed: bool,
  stem: size,
  room: coordinate,
  drop: coordinate,
  createAt: index,
  destroyAt: index,
  lifeline: ref,
  lifelineTo: ref,
  noteSide: oneOf(NOTE_SIDES),
  messageRange: object({ from: index, to: index }, undefined, messageRange),
  guard: text,
  branches: list(branch),
  meta,
};
/** A node's own slips: its label's, its angle written as `rotation` or
 *  `rotate`, and its flips written as draw.io names them. */
export const NODE_ALIASES: Record<string, string> = {
  ...LABEL_ALIASES,
  rotation: 'angle',
  rotate: 'angle',
  flipH: 'flipX',
  flipV: 'flipY',
};

/** The fields of `DiagramEdge`. */
export const EDGE: Spec = {
  id,
  from: ref,
  to: ref,
  variant: oneOf(EDGE_VARIANTS),
  label: text,
  labelRuns: textRuns,
  fromLabel: text,
  fromLabelRuns: textRuns,
  toLabel: text,
  toLabelRuns: textRuns,
  fromPort: port,
  toPort: port,
  fromAt: fraction,
  toAt: fraction,
  labelAt: fraction,
  labelOffset: coordinate,
  routing: oneOf(ROUTINGS, { bezier: 'curved' }),
  fromHead: arrowHead,
  toHead: arrowHead,
  dash: bool,
  dashStyle: oneOf(DASH_STYLES),
  waypoints: list(waypoint),
  style: object(EDGE_STYLE),
  name: text,
  hidden: bool,
  locked: bool,
  messageType: oneOf(MESSAGE_TYPES),
  y: coordinate,
  room: coordinate,
  loopSide: oneOf(LOOP_SIDES),
  meta,
};
export const EDGE_ALIASES: Record<string, string> = {
  ...LABEL_ALIASES,
  source: 'from',
  target: 'to',
};

/** The fields of `GroupLayout`. */
export const GROUP_LAYOUT: Spec = {
  name: named(GROUP_LAYOUTS),
  direction: oneOf(DIRECTIONS, { TD: 'TB' }),
  oneSided: bool,
  axis: oneOf(STACK_AXES),
  gap: inset,
};
const groupLayoutObject = object(GROUP_LAYOUT, undefined, needs('name'));

/** A group's rule. One whose name this release does not know is kept
 *  whole under `meta`, so the group is read as a plain group and its other
 *  fields wait with the name for a release that knows it. */
function groupLayout(value: unknown, f: Field): unknown {
  const name = isRec(value) ? own(value, 'name') : undefined;
  if (
    typeof name !== 'string' ||
    (GROUP_LAYOUTS as readonly string[]).includes(name) ||
    CUSTOM_NAME_RE.test(name)
  )
    return groupLayoutObject(value, f);
  f.keep(f.rel, value, f.path);
  tell(
    f,
    'kept-unknown-value',
    `The rule ${describe(name)} is not one this release knows; the layout is kept under meta, and the group is a plain group.`
  );
  return undefined;
}

/** The fields of `DiagramGroup`. */
export const GROUP: Spec = {
  id,
  label: text,
  labelRuns: textRuns,
  group: ref,
  frame: bool,
  collapsed: bool,
  hidden: bool,
  locked: bool,
  x: coordinate,
  y: coordinate,
  w: size,
  h: size,
  style: object(GROUP_STYLE),
  layout: groupLayout,
  name: text,
  meta,
};
/** A group that names its enclosing group with `parent` is read as naming it
 *  with `group`, with a note. */
export const GROUP_ALIASES: Record<string, string> = {
  ...LABEL_ALIASES,
  parent: 'group',
};

/** A glyph's view box: four numbers, the last two greater than 0. */
function viewBox(value: unknown, f: Field): unknown {
  if (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every(
      v =>
        typeof v === 'number' &&
        Number.isFinite(v) &&
        Math.abs(v) <= LIMITS.coordinate
    ) &&
    value[2] > 0 &&
    value[3] > 0
  )
    return [...value];
  return drop(
    f,
    `Expected a view box of four numbers, got ${describe(value)}.`
  );
}

/** The fields of `IconPath`. */
export const ICON_PATH: Spec = {
  d: pattern(ICON_PATH_RE, LIMITS.iconPathLength),
  paint: oneOf(['fill', 'stroke']),
  strokeWidth: size,
  fillRule: oneOf(['evenodd']),
  color: pattern(HEX_COLOR_RE, 9),
};

/** The fields of `DocIcon`. An icon with no id, view box or path, or with
 *  more paths than a glyph may have, is left out. */
export const DOC_ICON: Spec = {
  id: pattern(DOC_ICON_ID_RE, Number.POSITIVE_INFINITY),
  viewBox,
  paths: list(object(ICON_PATH, undefined, needs('d', 'paint'))),
  colors: oneOf(['keep']),
};

const docIconList = list(
  object(DOC_ICON, undefined, (out, f) => {
    const paths = out.paths;
    if (!Array.isArray(paths) || paths.length === 0)
      return drop(f, 'An icon needs at least one path.');
    if (paths.length > LIMITS.iconPaths)
      return drop(f, `An icon has at most ${LIMITS.iconPaths} paths.`);
    return needs('id', 'viewBox')(out, f);
  })
);

/** The icons a document carries: the first of each id, up to
 *  `LIMITS.docIcons`. */
const docIcons: Coercer = (value, f) => {
  const read = docIconList(value, f) as Rec[] | undefined;
  if (!read) return read;
  const seen = new Set<unknown>();
  const out = read.filter(icon => !seen.has(icon.id) && seen.add(icon.id));
  if (out.length < read.length)
    tell(
      f,
      'dropped-value',
      `Left out ${read.length - out.length} icons whose id an earlier icon has.`
    );
  if (out.length <= LIMITS.docIcons) return out;
  tell(
    f,
    'dropped-value',
    `A document carries at most ${LIMITS.docIcons} icons; left out the rest.`
  );
  return out.slice(0, LIMITS.docIcons);
};
docIcons.list = true;

/** The fields of `Notation`. One with no name says nothing and is left
 *  out. */
const notationWord = pattern(NOTATION_RE, LIMITS.notationLength);
export const NOTATION: Spec = {
  name: notationWord,
  type: notationWord,
  variant: notationWord,
};

/** The document's own fields. `version`, `nodes`, `edges` and `groups` are
 *  read by `coerceDoc` itself; here they pass through untouched. */
export const DOC: Spec = {
  $schema: pattern(/^/, LIMITS.linkLength),
  version: v => v,
  kind: named(BUILTIN_KINDS),
  notation: object(NOTATION, undefined, needs('name')),
  direction: oneOf(DIRECTIONS, { TD: 'TB' }),
  layout: named(BUILTIN_LAYOUTS),
  oneSided: bool,
  background: color,
  nodes: v => v,
  edges: v => v,
  groups: v => v,
  icons: docIcons,
  meta,
};
export const DOC_ALIASES: Record<string, string> = { links: 'edges' };
