/* The lock command reads as what it would do: `Lock`, or `Unlock` when
   everything selected is locked already. */

import type { ReactNode } from 'react';
import { UiIcon } from './icons';
import { useUiLabels } from './labels';
import { allSelected, useRead } from './read';

/** For the lock command: `Unlock` when everything selected is locked,
 *  else `Lock`, with the matching icon. */
export function useLockWord(
  on: boolean
): { label: string; icon: ReactNode } | undefined {
  const words = useUiLabels();
  const all = useRead(s => allSelected(s, 'locked'));
  if (!on) return undefined;
  return all
    ? { label: words.unlock, icon: <UiIcon name='unlock' /> }
    : { label: words.lock, icon: <UiIcon name='lock' /> };
}
