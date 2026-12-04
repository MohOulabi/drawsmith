import type { DiagramDoc } from '@drawsmith/core';
import type { ServiceRow } from './services-api';

const TEAM_COLOR = { web: 'sky', payments: 'amber', data: 'teal' } as const;

export function servicesToDiagram(
  rows: ServiceRow[],
  positions: Record<string, { x: number; y: number }> = {}
): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'LR', // [!mark direction]
    // [!mark nodes:6] [!note A node with no x and y is placed by the library.]
    nodes: rows.map(row => ({
      id: row.id,
      label: row.name,
      style: { color: TEAM_COLOR[row.team] },
      ...positions[row.id],
    })),
    // [!mark edges:7] [!note Every line needs an id of its own. One made from its two ends stays the same between requests.]
    edges: rows.flatMap(row =>
      row.dependsOn.map(target => ({
        id: `${row.id}->${target}`,
        from: row.id,
        to: target,
      }))
    ),
  };
}
