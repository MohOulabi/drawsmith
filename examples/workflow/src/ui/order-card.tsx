// Each step of the order workflow drawn as its card, with its kind's icon,
// a line on what it is set to do, its status in the page's words and the
// on switch; anything else as the editor draws it.

import type { RenderNode } from '@drawsmith/react';
import { StepCard } from '@/components/workflow/step-card';
import type { Words } from '../words';
import type { Kind, OrderKinds } from '../workflow/kinds';
import { kindIcon } from './kind-icons';

/** The editor's `renderNode` for the order workflow's steps. */
export function orderRenderNode(kinds: OrderKinds, words: Words): RenderNode {
  return (node, state) =>
    kinds.kindOf(node) === undefined ? undefined : (
      <StepCard
        kinds={kinds}
        node={node}
        state={state}
        icon={kindIcon}
        summary={n =>
          words.summary[kinds.kindOf(n) as Kind](kinds.settingsOf(n))
        }
        statusWords={words.status}
        onSwitch={{ label: words.enabled, off: words.off }}
      />
    );
}
