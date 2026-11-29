// The icon of each kind of step, as the rail, the cards and the menus show
// it. The steps' shapes draw the same icons in pictures
// (../workflow/glyphs.ts).

import type * as React from 'react';
import { BranchIcon } from '@/components/icons/branch';
import { CodeIcon } from '@/components/icons/code';
import { HistoryIcon } from '@/components/icons/history';
import { PlayIcon } from '@/components/icons/play';
import { StopIcon } from '@/components/icons/stop';
import type { Kind } from '../workflow/kinds';

export const KIND_ICONS: Record<
  Kind,
  React.ComponentType<{ size?: number }>
> = {
  trigger: PlayIcon,
  action: CodeIcon,
  condition: BranchIcon,
  wait: HistoryIcon,
  end: StopIcon,
};

/** A kind's icon at the size a card draws it. */
export function kindIcon(kind: string): React.ReactNode {
  const Icon = KIND_ICONS[kind as Kind];
  return Icon ? <Icon size={16} /> : null;
}
