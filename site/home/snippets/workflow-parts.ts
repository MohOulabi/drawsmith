import type { DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import type { MarkStore, RenderNode } from '@drawsmith/react';

/** What the workflow example is given: the workflow, its step shapes, the
 *  marks a run sets and the card each step is drawn with. */
export interface WorkflowParts {
  workflow: DiagramDoc;
  steps: ShapeDefinition[];
  marks: MarkStore;
  card: RenderNode;
}
