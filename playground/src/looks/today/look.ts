// Today's look: the default theme, which is Lineweight's, with nothing
// changed, so every other look is compared with what exists.
import { createTheme } from '@drawsmith/core/theme';
import type { Look } from '../types';

export const look: Look = {
  id: 'today',
  name: 'Today',
  intent:
    'Drawsmith as it ships now: the default theme, which is the Lineweight design system’s (ink on a near-white ground, hairlines, Fustat) and the page as the other examples draw it. It is here to be compared with, not to be chosen for its own sake.',
  theme: createTheme(),
};
