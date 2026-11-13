import type { FontSet } from '@drawsmith/core/font-set';
import type { Theme } from '@drawsmith/core/svg';

// What identifies an input, so that the same input is never drawn twice:
// on one page as the host re-renders, and across the server and the browser
// when the server drew it first.

/** A key that changes only when the input does: the text itself, or the
 *  document's JSON, so a host that rebuilds an equal document on every
 *  render does not lay it out again. */
export function inputKey(source: string | undefined, doc: unknown): string {
  if (typeof source === 'string') return `m${source}`;
  if (doc === undefined || doc === null) return 'none';
  if (typeof doc === 'string') return `j${doc}`;
  try {
    return `d${JSON.stringify(doc)}`;
  } catch {
    // Something JSON cannot write (a cycle): coerceDoc says what it makes
    // of it. Each new object is a new input.
    return `o${Math.random()}`;
  }
}

/** FNV-1a over UTF-16 code units from a given seed, as 8 hex digits. */
function fnv(s: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** A short fingerprint of an input, sent with a drawing made on the server
 *  so the browser can tell it was made from the input it has, without
 *  sending the input twice. Two 32-bit hashes, 64 bits in all. */
export function inputFingerprint(
  source: string | undefined,
  doc: unknown,
  theme?: Theme,
  stackLeaves?: number,
  fontSet?: FontSet
): string {
  const key = inputKey(source, doc);
  const print = `${fnv(key, 0x811c9dc5)}${fnv(key, 0x050c5d1f)}${key.length.toString(16)}`;
  const stack = stackLeaves !== undefined ? `-s${stackLeaves}` : '';
  return (
    (theme ? `${print}-${themeKey(theme)}` : print) +
    stack +
    (fontSet ? `-f${fontSet.id}` : '')
  );
}

const THEME_KEYS = new WeakMap<Theme, string>();

/** A short print of a theme's content: equal themes get the same print, on
 *  a server and in the browser alike, and one theme object is read once.
 *  @internal */
export function themeKey(theme: Theme): string {
  let key = THEME_KEYS.get(theme);
  if (key === undefined) {
    const text = JSON.stringify(theme);
    key = `${fnv(text, 0x811c9dc5)}${fnv(text, 0x050c5d1f)}`;
    THEME_KEYS.set(theme, key);
  }
  return key;
}

/** Whether a font set gives any theme key. */
export function givesKeys(fontSet: FontSet | undefined): fontSet is FontSet {
  return fontSet !== undefined && Object.keys(fontSet.keys).length > 0;
}

/**
 * `theme` with a font set's keys naming its families first, as
 * `fontSetTheme` in `@drawsmith/core/font-set` gives it (written out here
 * so the viewer and the canvas need not load that entry to scope their
 * colours); `theme` itself when the set gives no key. @internal
 */
export function keyedTheme(theme: Theme, fontSet: FontSet | undefined): Theme {
  if (!givesKeys(fontSet)) return theme;
  const fonts = { ...theme.fonts };
  for (const [k, family] of Object.entries(fontSet.keys) as [
    keyof Theme['fonts'],
    string,
  ][]) {
    const quoted = family.includes("'")
      ? `"${family.replace(/"/g, '')}"`
      : `'${family}'`;
    if (!theme.fonts[k].startsWith(quoted))
      fonts[k] = `${quoted}, ${theme.fonts[k]}`;
  }
  return { ...theme, fonts };
}

/** The print a viewer's root carries for its own theme and the keys of
 *  its font set: undefined when it has neither. @internal */
export function viewerThemeKey(
  theme: Theme | undefined,
  fontSet: FontSet | undefined
): string | undefined {
  const keys = givesKeys(fontSet);
  if (!theme && !keys) return undefined;
  const base = theme ? themeKey(theme) : 'default';
  if (!keys) return base;
  const text = JSON.stringify(fontSet.keys);
  return `${base}-${fnv(text, 0x811c9dc5)}`;
}

/** The selector a theme's variables are scoped to: the root of each
 *  diagram drawn in it carries `data-drawsmith-theme` with the theme's
 *  print. Here and not beside the hooks, so the server entry reaches it
 *  without React's client hooks. @internal */
export function themeScope(key: string): string {
  return `[data-drawsmith-theme="${key}"]`;
}
