// A node to add, as a host or a gesture describes it before it has a
// place, and the size it will be drawn at. Placing with the pointer,
// adding a connected node and the keys that add nodes all take one.

import type { ShapeRegistry } from '@drawsmith/core';
import type { NodeContent } from '@drawsmith/core/edit';
import type { MeasureNode } from './picture';

/** A node to add: anything `addNode` takes (shape, label, size, style,
 *  icon), with its place and frame left to where it is put. */
export type NodeSpec = Omit<NodeContent, 'x' | 'y' | 'group'>;

/** The size `spec` will be drawn at: its own, else what its text needs,
 *  else its shape's. */
export function specSize(
  measureNode: MeasureNode,
  shapes: ShapeRegistry,
  spec: NodeSpec
): { w: number; h: number } {
  const measured = measureNode({ id: '', ...spec })?.size;
  const shape = shapes.get(spec.shape).size;
  return {
    w: spec.w ?? measured?.w ?? shape.w,
    h: spec.h ?? measured?.h ?? shape.h,
  };
}
