/* How long layout waits for a part it loads on demand: a layout of one
   kind, the edge router, ELK, or ELK's worker starting. A page whose
   script files are refused or never answered would otherwise wait for
   ever with nothing said; past the limit the part counts as not loaded,
   and the layout ends as a failure that says so. */

/** How long a part loaded on demand may take to arrive, in milliseconds. */
export const PART_LOAD_LIMIT_MS = 20_000;

/** What a person can do about a part that did not arrive. */
export const RELOAD_ADVICE =
  'Reload the page; if it happens again, check that the page can load its own script files.';

declare function setTimeout(
  fn: () => void,
  ms: number
): number | { unref?(): void };
declare function clearTimeout(id: unknown): void;

/** What a part that did not arrive in time rejects with. */
export class LoadLimitError extends Error {}

/**
 * `load`, or a `LoadLimitError` once `limit` milliseconds pass without it
 * settling. `what` names the part in the error, as in "it" or "the edge
 * router". The timer never keeps a server or a test process alive.
 */
export function withinLoadLimit<T>(
  load: Promise<T>,
  what: string,
  limit: number = PART_LOAD_LIMIT_MS
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new LoadLimitError(
          `${what} did not arrive within ${limit / 1000} seconds`
        )
      );
    }, limit);
    if (typeof timer === 'object') timer.unref?.();
    load.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
