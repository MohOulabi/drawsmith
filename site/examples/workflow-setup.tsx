'use client';

import { createTheme } from '@drawsmith/core/svg';
import type { RenderNode } from '@drawsmith/react';
import { orderRenderNode } from '@workflow/ui/order-card';
import { WORDS } from '@workflow/words';
import { type OrderKinds, orderKinds } from '@workflow/workflow/kinds';
import { orderRules } from '@workflow/workflow/play';
import { ORDER_MARKS } from '@workflow/workflow/states';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import '@drawsmith/workflow/run.css';

// What every workflow example on these pages shares, from the workflow
// example's own files: its words, its step kinds, the theme with the
// run's marks, and each step drawn as a card.
export const WORDS_EN = WORDS.en;

/** Lineweight, with the run's states as marks. */
export const WORKFLOW_THEME = createTheme(
  { marks: ORDER_MARKS },
  LINEWEIGHT_THEME
);

/** The step kinds, made once for every editor on the page, their cards
 *  set in by the theme's own padding. */
export const KINDS_EN: OrderKinds = orderKinds(
  false,
  WORDS_EN.labels,
  WORKFLOW_THEME.node.padding
);

/** The step shapes, one for each kind. */
export const STEP_SHAPES = KINDS_EN.pack.shapes;

/** The rules a workflow meets before it runs. */
export const RULES_EN = orderRules(KINDS_EN);

/** Each step drawn as its card, anything else as the editor draws it. */
export const renderStep: RenderNode = orderRenderNode(KINDS_EN, WORDS_EN);
