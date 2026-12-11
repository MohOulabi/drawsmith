import { defineKind, type Kind } from '@drawsmith/core';
import { layOut, roadmapLook, stageShape } from './roadmap-drawing';

/** A roadmap: stages in a row, each as long as its weeks, milestones at
 *  the end of their stage, and lines from a stage to one that waits for
 *  it. */
export const roadmap: Kind = defineKind({
  name: 'custom:roadmap',
  label: 'Roadmap',
  // [!mark shapes:1] [!note Wherever the kind is given, its shapes are drawn, with nothing else to pass.]
  shapes: [stageShape],
  // [!mark layout:4]
  layout: {
    run: async (doc, { sizes }) => layOut(doc, sizes),
    // [!note The same places at once, with no waiting. A drag asks it to know where things would stand.]
    runNow: (doc, { sizes }) => layOut(doc, sizes),
  },
  // [!mark look:1]
  look: roadmapLook,
  // [!mark editing:5]
  editing: {
    byPosition: false,
    bends: false, // [!note The layout draws every line, so no bend handles.]
    ends: false, // [!note And sets their ends, so no end handles either.]
  },
});
