/* What every part shares: a class name that may depend on the part's
   state, and that state written as `data-*` attributes for a stylesheet
   to read. */

/** A part's class: a string, or a function of its state. */
export type PartClassName<S> = string | ((state: S) => string | undefined);

/** The part's own class, then the host's. */
export function classOf<S>(
  base: string,
  given: PartClassName<S> | undefined,
  state: S
): string {
  const extra = typeof given === 'function' ? given(state) : given;
  return extra ? `${base} ${extra}` : base;
}

/** `{ active: true, open: false }` as `{ 'data-active': '' }`: an
 *  attribute for each state that holds. */
export function dataOf<S extends object>(state: S): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, on] of Object.entries(state))
    if (on === true) out[`data-${key}`] = '';
  return out;
}
