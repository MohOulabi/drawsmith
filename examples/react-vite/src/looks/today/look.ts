// Today's look: the default theme, which is Lineweight's, and the kit's
// own stylesheet, with nothing changed, so every candidate is compared with
// what exists.
import { createTheme } from '@drawsmith/core/svg';
import type { Look } from '../types';

export const look: Look = {
  id: 'today',
  name: 'Today',
  intent:
    'Drawsmith as it ships now: the default theme, which is the Lineweight design system’s (ink on a near-white ground, hairlines, Fustat), the kit’s neutral stylesheet and the page as the other examples draw it. It is here to be compared with, not to be chosen for its own sake.',
  theme: createTheme(),
};
