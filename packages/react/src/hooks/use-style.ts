/* The selection's style, field by field, as a colour picker or a style
   panel reads it, and `styleSelection` to change it. */

import {
  type DiagramDoc,
  type DiagramNode,
  type HostLayouts,
  type Id,
  PALETTE_KEYS,
  type PaletteKey,
} from '@drawsmith/core';
import { editingOf, lockedBy } from '@drawsmith/core/document';
import {
  type ApplyResult,
  lookup,
  type RunOptions,
  type StoreState,
  type StylePatch,
  styleReach,
  styleSelection,
} from '@drawsmith/core/edit';
import { shapeByKind } from '@drawsmith/core/svg';
import {
  DEFAULT_THEME,
  shadowLooks,
  type TextRole,
  type Theme,
} from '@drawsmith/core/theme';
import { useMemo } from 'react';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** What a style field reads when the selected elements differ. */
export const MIXED: unique symbol = Symbol('drawsmith.mixed');

/** The type of `MIXED`. */
export type Mixed = typeof MIXED;

/** A style field of the selection: its value, `null` when it is not set
 *  (the theme's default applies), or `MIXED` when the elements differ. */
export type StyleField<T> = T | null | Mixed;

/** The selection's style. A field is present only when some selected
 *  element takes it (a fill for nodes and frames, arrowheads for edges), so
 *  a panel shows a control exactly when it would do something. */
export type StyleValues = {
  readonly [K in keyof StylePatch]?: StyleField<
    Exclude<StylePatch[K], null | undefined>
  >;
};

/** What `useStyle` returns. */
export interface StyleValue {
  /** The selection's style, field by field. `color` is the stroke: the
   *  outline and accent of nodes and frames, the line of edges. */
  readonly values: StyleValues;
  /** How many elements a change would style: the selection, groups that
   *  are not drawn standing for what they hold, without locked elements. */
  readonly count: number;
  /** The theme's palette keys, which follow the theme (`var(--drawsmith-<key>)`).
   *  A hex colour is accepted too, but does not re-theme. */
  readonly palette: readonly PaletteKey[];
  /** A name a person reads for each palette key: the theme's
   *  `paletteNames` (the `EditorRoot`'s theme, else the default one), else
   *  the key itself, so a colour picker can say "Madder" for `rose`. */
  readonly paletteNames: Readonly<Record<PaletteKey, string>>;
  /** The names of the shadows the theme draws (the `EditorRoot`'s theme,
   *  else the default one), in the theme's order: what `style.shadow` may
   *  be set to. */
  readonly shadows: readonly string[];
  /** Styles the selection as one undo step; `null` clears a field.
   *  `options` are the store's run options: `{ merge: true, ifVersion }`
   *  folds a change into the step before it, as a run of arrow-key steps
   *  in a number field does. */
  setStyle(patch: StylePatch, options?: RunOptions): ApplyResult;
}

type Fields = Record<string, unknown>;

const SHARED = [
  'color',
  'textColor',
  'strokeWidth',
  'opacity',
  'font',
  'fontSize',
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
] as const;

/** The fields under `style` each kind takes, as `styleSelection` writes
 *  them. */
const STYLE_KEYS = {
  node: [
    ...SHARED,
    'fill',
    'gradient',
    'gradientDirection',
    'radius',
    'shadow',
    'padding',
    'dash',
    'dashStyle',
  ],
  group: [
    ...SHARED,
    'fill',
    'gradient',
    'gradientDirection',
    'radius',
    'shadow',
    'dash',
    'dashStyle',
  ],
  edge: [...SHARED, 'labelFill', 'jumps'],
} as const;

/** What `styleSelection` reaches from the selection (`styleReach`): a
 *  frame alone, a group that is not drawn through what it holds, without
 *  locked elements, which it leaves alone. */
function styled(doc: DiagramDoc, selection: readonly Id[]): Id[] {
  return styleReach(doc, selection, id => lockedBy(doc, id) !== undefined);
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The style values of `ids` in `doc`. A line's arrowheads are left out
 *  where the diagram draws none (`editingOf(doc, id, host).ends`: a
 *  mind map), read with the host's layouts when `host` is given. */
export function styleOf(
  doc: DiagramDoc,
  ids: readonly Id[],
  host?: HostLayouts
): StyleValues {
  const out: Record<string, unknown> = {};
  const take = (key: string, value: unknown) => {
    const v = value ?? null;
    if (!(key in out)) out[key] = v;
    else if (out[key] !== MIXED && !same(out[key], v)) out[key] = MIXED;
  };
  for (const id of ids) {
    const found = lookup(doc, id);
    if (!found) continue;
    const el = found.el as unknown as Fields;
    const style = (el.style ?? {}) as Fields;
    for (const key of STYLE_KEYS[found.kind]) take(key, style[key]);
    if (found.kind === 'node') {
      // A lifeline keeps its shape, and so do a fragment and a bar or note
      // tied to a lifeline or to messages, as `styleSelection` keeps
      // them, so they do not show one to change.
      const keeps =
        el.shape === 'lifeline' ||
        el.shape === 'fragment' ||
        el.lifeline !== undefined ||
        el.messageRange !== undefined;
      // A node whose kind's look gives its shape has none to choose
      // (`shapeByKind`): the look would draw over it.
      if (
        !keeps &&
        !shapeByKind(doc, el as unknown as DiagramNode, host?.kinds)
      )
        take('shape', el.shape);
      take('icon', el.icon);
      take('align', style.align);
      take('valign', style.valign);
      take('iconColor', style.iconColor);
      take('iconSize', style.iconSize);
      take('iconPlace', style.iconPlace);
      take('link', el.link);
    } else if (found.kind === 'edge') {
      const message = el.variant === 'message';
      if (!message) take('routing', el.routing);
      if (editingOf(doc, id, host).ends) {
        take('fromHead', el.fromHead);
        take('toHead', el.toHead);
      }
      take('dash', el.dash);
      take('dashStyle', el.dashStyle);
      if (message) take('messageType', el.messageType);
    }
  }
  return out as StyleValues;
}

/** The style slice of a state. */
export interface StyleSlice {
  values: StyleValues;
  count: number;
}

export function selectStyle(state: StoreState): StyleSlice {
  const ids = styled(state.doc, state.selection);
  return { values: styleOf(state.doc, ids, state), count: ids.length };
}

function sameSlice(a: StyleSlice, b: StyleSlice): boolean {
  return a.count === b.count && shallowEqual(a.values, b.values);
}

/** The selection's style and how to change it: what a host's own colour
 *  picker and style panel are built on. Re-renders only when the style it
 *  reports changes. */
export function useStyle(): StyleValue {
  const { store, theme } = useRootContext('useStyle');
  const slice = useStoreSelector(store, selectStyle, [], sameSlice);
  const drawn = theme ?? DEFAULT_THEME;
  const given = drawn.paletteNames;
  const paletteNames = useMemo(
    () =>
      Object.fromEntries(PALETTE_KEYS.map(k => [k, given?.[k] ?? k])) as Record<
        PaletteKey,
        string
      >,
    [given]
  );
  const shadows = useMemo(
    () => shadowLooks(drawn).map(([name]) => name),
    [drawn]
  );
  return useMemo(
    () => ({
      ...slice,
      palette: PALETTE_KEYS,
      paletteNames,
      shadows,
      setStyle: (patch: StylePatch, options?: RunOptions) =>
        store.run(styleSelection, { style: patch }, options),
    }),
    [slice, store, paletteNames, shadows]
  );
}

/** What a style field is when it is not set, as the theme draws it. */
export interface StyleDefaults {
  readonly font?: string;
  readonly fontSize?: number;
  readonly fontWeight?: number;
  readonly strokeWidth?: number;
  readonly radius?: number;
  /** The side of a node's icon drawn with its label. */
  readonly iconSize?: number;
}

/** The kinds of text and outline a style change reaches. A node with
 *  compartments (a class or entity box) sets its title in a role of its
 *  own. */
type Drawn = 'node' | 'box' | 'edge' | 'group';

/** The defaults of one kind in `theme`. A node's corner radius is not
 *  here: each shape draws its own when none is set. */
function defaultsOf(kind: Drawn, theme: Theme): StyleDefaults {
  const text = (role: TextRole) => ({
    font: 'sans',
    fontSize: role.fontSize,
    fontWeight: role.fontWeight,
  });
  if (kind === 'edge')
    return { ...text(theme.edge), strokeWidth: theme.edge.strokeWidth };
  if (kind === 'group')
    return {
      ...text(theme.frame),
      strokeWidth: theme.frame.strokeWidth,
      radius: theme.frame.radius,
    };
  return {
    ...text(kind === 'box' ? theme.compartment.title : theme.node),
    strokeWidth: theme.node.strokeWidth,
    iconSize: theme.node.iconSize,
  };
}

const NO_DEFAULTS: StyleDefaults = Object.freeze({});

function kindsOf(state: StoreState): string {
  const kinds = new Set<Drawn>();
  for (const id of styled(state.doc, state.selection)) {
    const found = lookup(state.doc, id);
    if (!found) continue;
    kinds.add(
      found.kind === 'node' && found.el.compartments ? 'box' : found.kind
    );
  }
  return [...kinds].sort().join(' ');
}

/**
 * What each style field of the selection is when it is left unset, as the
 * theme draws it, for a panel to show as a placeholder: a field is present
 * only when every element a change would reach has the same default (a
 * node's text is 15 and an edge's 12.5, so the two together have none).
 * A node's corner radius depends on its shape and is never here. `given`
 * is the theme the canvas draws with; absent, the `EditorRoot`'s, else the
 * default one. Re-renders
 * only when the kinds of element selected change.
 */
export function useStyleDefaults(given?: Theme): StyleDefaults {
  const root = useRootContext('useStyleDefaults');
  const { store } = root;
  const theme = given ?? root.theme ?? DEFAULT_THEME;
  const kinds = useStoreSelector(store, kindsOf, []);
  return useMemo(() => {
    if (!kinds) return NO_DEFAULTS;
    const each = (kinds.split(' ') as Drawn[]).map(k => defaultsOf(k, theme));
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(each[0] ?? {}) as (keyof StyleDefaults)[]) {
      const v = each[0]?.[key];
      if (each.every(d => d[key] === v)) out[key] = v;
    }
    return out as StyleDefaults;
  }, [kinds, theme]);
}
