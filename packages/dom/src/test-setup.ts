/* Set up before every test file; nothing in the package entries imports
   this.

   `vi.waitFor` gives up after one second by default. A session's first
   layout loads the engine and the font tables and runs ELK, which takes
   well over a second when the machine is busy, so a test would fail while
   the code under test was only slow to start. It waits up to fifteen
   seconds instead (the test itself has thirty, in vitest.config.ts); a
   wait that never ends still fails, with what it was waiting for. */
import { vi } from 'vitest';

/** How long a test waits for something asynchronous, in milliseconds. */
export const WAIT = 15_000;

const waitFor = vi.waitFor;
vi.waitFor = ((callback, options) => {
  const given = typeof options === 'number' ? { timeout: options } : options;
  const timeout = given?.timeout ?? WAIT;
  return waitFor(callback, { ...given, timeout }).catch((error: unknown) => {
    // The last failure says what was awaited; say for how long too.
    if (error instanceof Error)
      error.message = `still not so after ${timeout} ms: ${error.message}`;
    throw error;
  });
}) as typeof vi.waitFor;
