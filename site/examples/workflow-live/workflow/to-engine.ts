import type { DiagramDoc } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import type { StepSettings } from '@drawsmith/workflow';
import { stepTypes } from './step-types';

/** One step as an engine of yours might take it: what it is, how it is
 *  set, and the step each of its outs leads to. */
export interface EngineStep {
  id: string;
  stepType: string;
  name: string;
  settings: StepSettings;
  next: Record<string, string>;
}

// [!mark engine:22]
export function toEngine(doc: DiagramDoc): EngineStep[] {
  // [!note The steps and lines as a graph: each step's lines by the port they leave by.]
  const graph = readGraph(doc);
  // [!note Every step after every step with a line to it.]
  return graph.order.flatMap(id => {
    const node = doc.nodes.find(n => n.id === id);
    const stepType = stepTypes.typeOf(node);
    if (!node || stepType === undefined) return [];
    const next: Record<string, string> = {};
    for (const link of graph.outgoing(id)) {
      const out = link.port ?? stepTypes.portsOf(node).outs[0]?.name;
      if (out) next[out] = link.node;
    }
    return [
      {
        id,
        stepType,
        name: node.label ?? id,
        settings: stepTypes.settingsOf(node),
        next,
      },
    ];
  });
}
