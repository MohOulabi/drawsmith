// Events a check makes in the page itself, as expressions to evaluate
// there, for inputs an engine cannot be given from outside: Playwright's
// WebKit only taps and has no input method. Such events reach the page's
// own listeners as a browser's would, but the browser does nothing of its
// own with them (no menu on a long press, no text selected, no scrolling),
// so a check that holds what the browser itself does is not driven this way.

import type { Finger } from './browser.ts';

/**
 * Types `text` into the focused field as an input method confirms it in
 * Safari, where the composition ends first and the Enter that confirmed it
 * arrives after it, with key code 229 and `isComposing` false (Chrome sends
 * that Enter while still composing). Replaces the field's selection. Gives
 * the key down's `keyCode` as the page read it, to show the event carried
 * it.
 */
export function safariComposition(text: string): string {
  return `(() => {
    const t = document.activeElement;
    const proto = t instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
    const text = ${JSON.stringify(text)};
    const before = t.value.slice(0, t.selectionStart ?? t.value.length);
    const after = t.value.slice(t.selectionEnd ?? t.value.length);
    t.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    set.call(t, before + text + after);
    t.setSelectionRange(before.length + text.length, before.length + text.length);
    t.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: text }));
    t.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: text }));
    const down = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, which: 229, bubbles: true, cancelable: true });
    t.dispatchEvent(down);
    t.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    return down.keyCode;
  })()`;
}

/**
 * Fingers as the pointer events a touch screen gives a page: `start` puts
 * down the fingers not yet down, at the element under each; `move` moves
 * every finger given; `end` with no fingers lifts them all, and with some
 * lifts the others. Each finger is a pointer of type `touch`, the first one
 * down primary; moves and lifts go to the element a finger was put down on,
 * as an implicit capture would send them.
 */
export function pageTouch(
  type: 'start' | 'move' | 'end',
  fingers: Finger[]
): string {
  return `(() => {
    const down = window.__fingers ??= new Map();
    const given = ${JSON.stringify(fingers)};
    const send = (kind, f, target, pressed) => {
      target.dispatchEvent(new PointerEvent(kind, {
        bubbles: true, cancelable: kind !== 'pointercancel', composed: true,
        pointerId: 1000 + f.id, pointerType: 'touch', isPrimary: f.primary,
        clientX: f.x, clientY: f.y, screenX: f.x, screenY: f.y,
        width: 20, height: 20, pressure: pressed ? 0.5 : 0,
        button: kind === 'pointermove' ? -1 : 0, buttons: pressed ? 1 : 0,
      }));
    };
    if (${JSON.stringify(type)} === 'start')
      for (const f of given) {
        if (down.has(f.id)) continue;
        const target = document.elementFromPoint(f.x, f.y) ?? document.body;
        const finger = { ...f, primary: down.size === 0, target };
        down.set(f.id, finger);
        send('pointerdown', finger, target, true);
      }
    if (${JSON.stringify(type)} === 'move')
      for (const f of given) {
        const finger = down.get(f.id);
        if (!finger) continue;
        Object.assign(finger, { x: f.x, y: f.y });
        send('pointermove', finger, finger.target, true);
      }
    if (${JSON.stringify(type)} === 'end') {
      const kept = new Set(given.map(f => f.id));
      for (const [id, finger] of [...down]) {
        if (kept.has(id)) continue;
        down.delete(id);
        send('pointerup', finger, finger.target, false);
      }
    }
  })()`;
}
