/* `AbortController` is a global in every runtime the runner runs in (Node,
   Bun, browsers and workers), but only the DOM library and Node's own types
   declare it, and the package compiles with neither. This is the part the
   runner uses; a host's own types declare the whole. */

interface AbortSignal {
  readonly aborted: boolean;
  readonly reason: unknown;
  addEventListener(type: 'abort', listener: () => void): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

interface AbortController {
  readonly signal: AbortSignal;
  abort(reason?: unknown): void;
}

declare var AbortController: {
  prototype: AbortController;
  new (): AbortController;
};
