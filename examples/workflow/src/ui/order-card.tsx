// Each step of the order workflow drawn as its card, with its type's icon,
// a line on what it is set to do, its status in the page's words and the
// on switch; anything else as the editor draws it.

import type { RenderNode } from '@drawsmith/react';
import { StepCard } from '@/components/workflow/step-card';
import type { Words } from '../words';
import type { OrderStepTypes, StepTypeName } from '../workflow/step-types';
import { stepTypeIcon } from './step-type-icons';

/** The editor's `renderNode` for the order workflow's steps. */
export function orderRenderNode(
  stepTypes: OrderStepTypes,
  words: Words
): RenderNode {
  return (node, state) =>
    stepTypes.typeOf(node) === undefined ? undefined : (
      <StepCard
        stepTypes={stepTypes}
        node={node}
        state={state}
        icon={stepTypeIcon}
        summary={n =>
          words.summary[stepTypes.typeOf(n) as StepTypeName](
            stepTypes.settingsOf(n)
          )
        }
        statusWords={words.status}
        onSwitch={{ label: words.enabled, off: words.off }}
      />
    );
}
