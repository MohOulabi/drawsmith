// The icon of each step type, as the rail, the cards and the menus show
// it. The steps' shapes draw the same icons in pictures
// (../workflow/glyphs.ts).

import type * as React from 'react';
import { BranchIcon } from '@/components/icons/branch';
import { CodeIcon } from '@/components/icons/code';
import { HistoryIcon } from '@/components/icons/history';
import { PlayIcon } from '@/components/icons/play';
import { StopIcon } from '@/components/icons/stop';
import type { StepTypeName } from '../workflow/step-types';

export const STEP_TYPE_ICONS: Record<
  StepTypeName,
  React.ComponentType<{ size?: number }>
> = {
  trigger: PlayIcon,
  action: CodeIcon,
  condition: BranchIcon,
  wait: HistoryIcon,
  end: StopIcon,
};

/** A type's icon at the size a card draws it. */
export function stepTypeIcon(stepType: string): React.ReactNode {
  const Icon = STEP_TYPE_ICONS[stepType as StepTypeName];
  return Icon ? <Icon size={16} /> : null;
}
