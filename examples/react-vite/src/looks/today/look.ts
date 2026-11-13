// Today's look: the default theme and the kit's own stylesheet, with
// nothing changed, so every candidate is compared with what exists.
import { createTheme } from '@drawsmith/core/svg';
import type { Look } from '../types';

export const look: Look = {
  id: 'today',
  name: 'Today',
  intent:
    'Drawsmith as it ships now: the default theme, the kit’s neutral stylesheet and the page as the other examples draw it. It is here to be compared with, not to be chosen for its own sake.',
  theme: createTheme(),
};
