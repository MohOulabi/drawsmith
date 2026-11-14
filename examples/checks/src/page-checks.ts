// What the gallery's checks share: the keys they press, colours read as
// the page has them, WCAG contrast over the ground actually behind an
// element, and the focus ring of what has focus.

import type { Driver, Engine, Key } from './browser.ts';
import { ALT, CTRL } from './browser.ts';

/**
 * Checks of the registry's pages (the gallery, its editor, the workflow
 * example) that fail in WebKit for a reason found and stated, by name. A
 * check listed here that passes in WebKit prints a note, so the list stays
 * true.
 */
export const KNOWN_IN_WEBKIT: Record<string, string> = {};

export const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Space: { key: ' ', code: 'Space', keyCode: 32 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  F10: { key: 'F10', code: 'F10', keyCode: 121 },
  K: { key: 'k', code: 'KeyK', keyCode: 75 },
} satisfies Record<string, Key>;

/** What is held with Tab to walk every control. Safari's Tab reaches only
 *  fields and controls that keep a tab stop of their own (radios, tabs,
 *  sliders) unless the reader turns on "Press Tab to highlight each item";
 *  Option with Tab reaches buttons and links too, as Chrome's Tab does. */
export const TAB_WALK: Record<Engine, number> = { chrome: 0, webkit: ALT };

/** A key pressed and let go. Enter and Space type their character, so a
 *  plain button is activated as it is by a person. */
export async function press(
  browser: Driver,
  key: Key,
  modifiers = 0
): Promise<void> {
  const text =
    modifiers & CTRL
      ? undefined
      : key.key === 'Enter'
        ? '\r'
        : key.key === ' '
          ? ' '
          : undefined;
  await browser.key('down', key, modifiers, text ? { text } : {});
  await browser.key('up', key, modifiers);
  await Bun.sleep(30);
}

export const js = (value: unknown): string => JSON.stringify(value);

/** The element that has focus, named by id, label or text. */
export function focused(browser: Driver): Promise<string> {
  return browser.evaluate<string>(`(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return 'body';
    return e.id || e.getAttribute('aria-label') || (e.textContent || '').trim().slice(0, 40);
  })()`);
}

/** The region of the registry's editor focus is in, by its name
 *  (toolbar, rail, lists, canvas or panels), else the focused element's
 *  tag. */
export function regionOfFocus(browser: Driver): Promise<string> {
  return browser.evaluate<string>(
    "document.activeElement?.closest('[data-editor-region]')?.dataset.editorRegion ?? (document.activeElement?.tagName ?? 'none')"
  );
}

/** Gives focus to the first element `selector` finds, scrolled into
 *  view. */
export async function focus(browser: Driver, selector: string): Promise<void> {
  await browser.evaluate(
    `(() => { const e = document.querySelector(${js(selector)}); e.scrollIntoView({ block: 'center' }); e.focus(); })()`
  );
  await Bun.sleep(50);
}

/* Colours as the page has them, as 0-255 RGBA by drawing each into a
   canvas, so any colour the browser reads (oklab, color-mix) is read the
   same. Contrast is WCAG's, over the ground actually behind an element:
   every background from it up to the root, laid one over another. */
export const COLOUR_TOOLS = `
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  function rgba(c) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  }
  function over(top, below) {
    const a = top[3];
    return [0, 1, 2].map(i => top[i] * a + below[i] * (1 - a)).concat(1);
  }
  function ground(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let g = rgba(getComputedStyle(document.documentElement).backgroundColor);
    for (let i = layers.length - 1; i >= 0; i--) g = over(layers[i], g);
    return g;
  }
  function lum(c) {
    const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function ratio(a, b) {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  function shown(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const s = getComputedStyle(el);
    return !(s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)');
  }
  const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]';
`;

/** Every text on its ground, and every control border on what is behind
 *  the control. */
export async function contrastProblems(browser: Driver): Promise<string[]> {
  return browser.evaluate<string[]>(`(() => {
    ${COLOUR_TOOLS}
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg, .sr-only, [aria-hidden="true"]')) continue;
      if (el.closest(DISABLED)) continue;
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (!own || !shown(el)) continue;
      const s = getComputedStyle(el);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const g = ground(el);
      const r = ratio(over(rgba(s.color), g), g);
      const min = large ? 3 : 4.5;
      if (r < min) out.push('text ' + JSON.stringify(el.textContent.trim().slice(0, 30)) + ' ' + r.toFixed(2) + ' < ' + min);
    }
    const CONTROLS = '[data-slot=input], [data-slot=select-trigger], [data-slot=radio-group-item], [data-slot=slider-thumb], [data-slot=toggle-group], [data-slot=tabs-list], [data-slot=button][data-variant=plain]';
    for (const el of document.querySelectorAll(CONTROLS)) {
      if (el.closest(DISABLED) || el.matches(DISABLED) || !shown(el)) continue;
      const s = getComputedStyle(el);
      const g = ground(el.parentElement);
      const r = ratio(over(rgba(s.borderTopColor), g), g);
      if (r < 3) out.push('border of ' + el.dataset.slot + ' ' + r.toFixed(2) + ' < 3');
    }
    // Pigment swatches, in the swatch picker and in a colour field's
    // popover; a colour of the document's own is the document's choice.
    for (const el of document.querySelectorAll('[data-slot=swatch], [data-slot=colour-swatch]:not([data-colour^="#"]):not([data-colour=default])')) {
      if (el.matches(DISABLED) || el.closest(DISABLED) || !shown(el)) continue;
      const g = ground(el.parentElement);
      const r = ratio(over(rgba(getComputedStyle(el).backgroundColor), g), g);
      if (r < 3) out.push('swatch ' + (el.dataset.pigment ?? el.dataset.colour) + ' ' + r.toFixed(2) + ' < 3');
    }
    return out;
  })()`);
}

/** The focus ring of what has focus: its colour against what is behind
 *  it, or why there is none. */
export async function ringOfFocused(browser: Driver): Promise<{
  name: string;
  ok: boolean;
  why: string;
  inDiagram: boolean;
}> {
  return browser.evaluate(`(() => {
    ${COLOUR_TOOLS}
    const el = document.activeElement;
    // A ring that eases in is read where it ends.
    for (const a of el.getAnimations()) a.finish();
    const name = (el.id || el.getAttribute('aria-label') || el.dataset.slot || el.tagName) + ' ' + (el.dataset.slot || '') + ' ' + (el.getAttribute('role') || '') + ' ' + (el.textContent || '').trim().slice(0, 20);
    const inDiagram = !!el.closest('.drawsmith-view, .drawsmith-diagram');
    const s = getComputedStyle(el);
    const hand = rgba(getComputedStyle(document.documentElement).getPropertyValue('--lw-hand'));
    const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 2);
    let colour = null;
    let inset = false;
    // The command field shows focus by the rule under it turning to the
    // hand, as wide as the hand's line.
    const field = el.dataset.slot === 'command-input' ? el.closest('[data-slot=command-input-wrapper]') : null;
    if (field) {
      const f = getComputedStyle(field);
      const shadow = f.boxShadow;
      if (same(rgba(f.borderBottomColor), hand) && shadow !== 'none') colour = rgba(f.borderBottomColor);
      inset = true;
    } else if (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) {
      colour = rgba(s.outlineColor);
      inset = parseFloat(s.outlineOffset) < 0;
    } else if (same(rgba(s.borderTopColor), hand)) {
      colour = rgba(s.borderTopColor);
      inset = true;
    }
    if (!colour) return { name, ok: false, why: 'no ring', inDiagram };
    if (!same(colour, hand)) return { name, ok: false, why: 'ring is not the hand', inDiagram };
    const g = inset ? ground(el) : ground(el.parentElement);
    const r = ratio(colour, g);
    return { name, ok: r >= 3, why: r.toFixed(2), inDiagram };
  })()`);
}
