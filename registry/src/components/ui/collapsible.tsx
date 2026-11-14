'use client';

import { Collapsible as CollapsiblePrimitive } from 'radix-ui';
import type * as React from 'react';

/** A part that opens and closes, such as a group in the element list. It
 *  has no look of its own: its trigger and content carry it. */
function Collapsible(
  props: React.ComponentProps<typeof CollapsiblePrimitive.Root>
): React.JSX.Element {
  return <CollapsiblePrimitive.Root data-slot='collapsible' {...props} />;
}

/** The button that opens and closes it. */
function CollapsibleTrigger(
  props: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>
): React.JSX.Element {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      data-slot='collapsible-trigger'
      {...props}
    />
  );
}

/** What is shown while it is open. */
function CollapsibleContent(
  props: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>
): React.JSX.Element {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot='collapsible-content'
      {...props}
    />
  );
}

export { Collapsible, CollapsibleContent, CollapsibleTrigger };
