// Whether a first drawing has taken long enough to say what it is doing.
// Apart from states.tsx, which the server entry draws with and where no
// effect may run.

import { useEffect, useState } from 'react';
import { SAY_PROGRESS_AFTER } from './states';

/** True once `waiting` has held for `SAY_PROGRESS_AFTER` ms, until it
 *  stops. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SAY_PROGRESS_AFTER);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waiting && slow;
}
