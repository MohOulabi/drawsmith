/* Timers and AbortController, which core's types leave out (they are not
   in the ECMAScript library) but every runtime the tests use has. */
export const later: (callback: () => void, ms: number) => unknown = (
  globalThis as unknown as {
    setTimeout(callback: () => void, ms: number): unknown;
  }
).setTimeout;

/** The part of an `AbortController` the tests use. */
export interface Controller {
  readonly signal: {
    readonly aborted: boolean;
    addEventListener(type: 'abort', listener: () => void): void;
    removeEventListener(type: 'abort', listener: () => void): void;
  };
  abort(): void;
}

/** A new `AbortController`. */
export function controller(): Controller {
  const C = (globalThis as unknown as { AbortController: new () => Controller })
    .AbortController;
  return new C();
}
