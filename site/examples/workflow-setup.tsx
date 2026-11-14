'use client';

import { createTheme } from '@drawsmith/core/svg';
import type { RenderNode } from '@drawsmith/react';
import { StepCard } from '@workflow/ui/step-card';
import { WORDS } from '@workflow/words';
import { kindOf, stepShapes } from '@workflow/workflow/kinds';
import { RUN_MARKS } from '@workflow/workflow/states';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';

// What every workflow example on these pages shares, from the workflow
// example's own files: its words, the step shapes, the theme with the
// run's marks, and each step drawn as a card.
export const WORDS_EN = WORDS.en;

/** Lineweight, with the run's states as marks. */
export const WORKFLOW_THEME = createTheme(
  { marks: RUN_MARKS },
  LINEWEIGHT_THEME
);

/** The step shapes, made once for every editor on the page, their cards
 *  set in by the theme's own padding. */
export const STEP_SHAPES = stepShapes(
  false,
  WORDS_EN.kinds,
  WORKFLOW_THEME.node.padding
);

/** Each step drawn as its card, anything else as the editor draws it. */
export const renderStep: RenderNode = (node, state) =>
  kindOf(node) ? (
    <StepCard node={node} state={state} words={WORDS_EN} />
  ) : undefined;
