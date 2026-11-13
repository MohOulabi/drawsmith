/* Keys that belong to an input method. While a composition is open a key
   down says so with `isComposing`. The Enter that confirms it does in
   Chrome and Firefox, but Safari ends the composition first and sends
   that Enter afterwards, with `isComposing` false and key code 229, so a
   field that read only `isComposing` would act on it. */

/** Whether a key down is an input method's, not the person's own. */
export function composing(e: {
  readonly isComposing: boolean;
  readonly keyCode: number;
}): boolean {
  return e.isComposing || e.keyCode === 229;
}
