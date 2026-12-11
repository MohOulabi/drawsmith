// Chords as people write them (`Shift+Mod+Z`), read into a form a key event
// can be compared with, and written back for people to read.

import type { EditingModel } from '@drawsmith/core/edit';

/** Which keyboard a person has: `apple` makes `Mod` the Command key, and
 *  shows chords with the ⌘ ⇧ ⌥ ⌃ signs; `other` makes it Control. */
export type Platform = 'apple' | 'other';

/** The fields of a key event a keymap reads. A DOM `KeyboardEvent` has
 *  them all; tests and other hosts may pass a plain object. */
export interface KeyEventFields {
  readonly key: string;
  /** The physical key (`KeyZ`), read only when `key` cannot be: a key
   *  that is not a Latin character, or punctuation Shift or Alt changed. */
  readonly code?: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  /** True for the events a held key repeats. */
  readonly repeat?: boolean;
  /** Whether the key went to a text field. Absent: worked out from
   *  `target`. */
  readonly editable?: boolean;
  readonly target?: unknown;
  /** The kind of the diagram the key went to, as `editingOf` names its
   *  model of editing (`mindmap` for a mind map, a host kind's name),
   *  whose own bindings then apply (`KeyBinding.kind`). Absent: only the
   *  bindings for every diagram. */
  readonly kind?: EditingModel;
  /** A row of a table or a class box is selected, so the bindings for
   *  that (`when: 'row'`) apply first. */
  readonly row?: boolean;
}

/** A chord read for one platform, with `Mod` turned into Ctrl or Meta. */
export interface Chord {
  /** A lower-case character (`z`, `]`, ` `) or a named key (`ArrowLeft`),
   *  as `KeyboardEvent.key` names it. */
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

type Modifier = 'ctrl' | 'meta' | 'alt' | 'shift';

const MODIFIERS: Record<string, Modifier | ''> = {
  mod: '',
  ctrl: 'ctrl',
  control: 'ctrl',
  meta: 'meta',
  cmd: 'meta',
  alt: 'alt',
  option: 'alt',
  shift: 'shift',
};

/**
 * Reads `Shift+Mod+Z` for a platform: modifiers in any order and case, then
 * one key, a character or a `KeyboardEvent.key` name (`Space` for the space
 * bar, `Mod++` for plus). Throws on a modifier it does not know or a
 * missing key, so a typo in a host's keymap shows at once.
 */
export function parseKeys(keys: string, platform: Platform): Chord {
  const plus = keys === '+' || keys.endsWith('++');
  const body = plus ? keys.slice(0, -2) : keys;
  const parts = body ? body.split('+') : [];
  const key = plus ? '+' : (parts.pop() ?? '');
  const chord: Chord = {
    key: key.length === 1 ? key.toLowerCase() : key === 'Space' ? ' ' : key,
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
  };
  for (const part of parts) {
    const name = MODIFIERS[part.toLowerCase()];
    if (name === undefined) throw new Error(`Cannot read "${keys}"`);
    chord[name || (platform === 'apple' ? 'meta' : 'ctrl')] = true;
  }
  if (!key) throw new Error(`Cannot read "${keys}"`);
  return chord;
}

function id(
  ctrl: boolean,
  meta: boolean,
  alt: boolean,
  shift: boolean,
  key: string
): string {
  return `${+ctrl}${+meta}${+alt}${+shift}${key}`;
}

/** One string per chord on one platform, so two ways of writing the same
 *  keys compare equal (`Mod+Z` and `Ctrl+Z` off Apple platforms). */
export function chordId(keys: string, platform: Platform): string {
  const c = parseKeys(keys, platform);
  return id(c.ctrl, c.meta, c.alt, c.shift, c.key);
}

const PUNCTUATION: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
};

const LETTER = /^[a-z]$/;

/**
 * The chord ids a key event may stand for, best first. The rule:
 *
 * - `event.key` first, so a chord follows the layout the person types
 *   with: on AZERTY, `Mod+Z` is the key printed Z.
 * - When `key` is not a Latin character (a Russian or Arabic layout gives
 *   `я` or `ئ`, Option on a Mac composes `å`, or a dead key), the physical
 *   key in `event.code` instead, so undo stays on the Z position for
 *   everyone. Browsers' own shortcuts and the editors people use do the
 *   same.
 * - For digits and punctuation only, also `code` when Shift or Alt is held,
 *   because those change the character (`Shift+]` gives `}`). Letters never
 *   take this path, so a Latin layout's letters are always read from `key`.
 */
export function eventIds(e: KeyEventFields): string[] {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const keys = [key];
  const code = e.code ?? '';
  const physical = /^(Key|Digit).$/.test(code)
    ? code.slice(-1).toLowerCase()
    : PUNCTUATION[code];
  if (physical && physical !== key) {
    const notLatin =
      key.length === 1
        ? !/^[ -~]$/.test(key)
        : key === 'Dead' || key === 'Unidentified';
    const changed =
      (e.shiftKey || e.altKey) && !LETTER.test(physical) && !LETTER.test(key);
    if (notLatin || changed) keys.push(physical);
  }
  return keys.map(k => id(e.ctrlKey, e.metaKey, e.altKey, e.shiftKey, k));
}

/** Options of `formatKeys` and `ariaKeys`. */
export interface FormatOptions {
  readonly platform: Platform;
}

const ARROWS: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
};

const APPLE_NAMES: Record<string, string> = {
  ...ARROWS,
  Delete: '⌦',
  Backspace: '⌫',
  Escape: '⎋',
  Enter: '↩',
  Tab: '⇥',
};

const OTHER_NAMES: Record<string, string> = {
  ...ARROWS,
  Delete: 'Del',
  Escape: 'Esc',
};

function write(keys: string, platform: Platform, aria: boolean): string {
  const c = parseKeys(keys, platform);
  const key =
    c.key === ' ' ? 'Space' : c.key.length === 1 ? c.key.toUpperCase() : c.key;
  const signs = platform === 'apple' && !aria;
  const names = signs
    ? ['⌃', '⌥', '⇧', '⌘']
    : [aria ? 'Control' : 'Ctrl', 'Alt', 'Shift', 'Meta'];
  const out = [c.ctrl, c.alt, c.shift, c.meta].flatMap((on, i) =>
    on ? [names[i]] : []
  );
  out.push(aria ? key : ((signs ? APPLE_NAMES : OTHER_NAMES)[c.key] ?? key));
  return out.join(signs ? '' : '+');
}

/** What to show a person: `⇧⌘Z` on Apple platforms (Control, Option,
 *  Shift, Command, as menus there write them), `Ctrl+Shift+Z` elsewhere. */
export function formatKeys(keys: string, options: FormatOptions): string {
  return write(keys, options.platform, false);
}

/** The value for `aria-keyshortcuts`: `Meta+Z` on Apple platforms,
 *  `Control+Z` elsewhere, with keys named as `KeyboardEvent.key` names
 *  them. */
export function ariaKeys(keys: string, options: FormatOptions): string {
  return write(keys, options.platform, true);
}

interface NavigatorFields {
  readonly platform?: string;
  readonly userAgent?: string;
  readonly userAgentData?: { readonly platform?: string };
}

/** `apple` on macOS, iOS and iPadOS, else `other`, read from `nav` or the
 *  page's `navigator`. With no navigator (a server), `other`. */
export function detectPlatform(nav?: NavigatorFields): Platform {
  const n =
    nav ?? (globalThis as { navigator?: NavigatorFields }).navigator ?? {};
  const text = n.userAgentData?.platform || n.platform || n.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(text) ? 'apple' : 'other';
}

/** True for a text field: an input, a textarea, a select, or anything
 *  content-editable. Reads only `tagName` and `isContentEditable`. */
export function isEditableTarget(target: unknown): boolean {
  const t = Object(target) as {
    tagName?: unknown;
    isContentEditable?: unknown;
  };
  return (
    t.isContentEditable === true ||
    /^(input|textarea|select)$/i.test(String(t.tagName))
  );
}

/** Whether a key types a character: one character or emoji, with no
 *  modifier but Shift, not composed, and not Space, which pans. */
export function typesCharacter(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false;
  if (e.keyCode === 229 || e.key === ' ') return false;
  return (
    Array.from(e.key).length === 1 || /\p{Extended_Pictographic}/u.test(e.key)
  );
}
