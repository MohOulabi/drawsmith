/* Set up before every test file; nothing in the package entry imports this.

   `waitFor`, the `findBy` queries and `vi.waitFor` give up after one second
   by default. Drawing a diagram the first time loads the engine and the
   font tables, and a session's first layout runs ELK, which takes well over
   a second when the machine is busy, so a test would fail while the code
   under test was only slow to start. They all wait up to fifteen seconds
   instead (the test itself has thirty, in vitest.config.ts); a wait that
   never ends still fails, with what it was waiting for. */
import { configure } from '@testing-library/react';
import { vi } from 'vitest';

/** How long a test waits for something asynchronous, in milliseconds. */
export const WAIT = 15_000;

configure({ asyncUtilTimeout: WAIT });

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
