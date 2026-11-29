/**
 * The corpus manifest: its types and the one formatter both scripts use, so a
 * regenerate never reflows the hand-written entries.
 */

export const KINDS = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'org',
  'network',
  'architecture',
  'requirement',
  'c4',
  'journey',
  'gantt',
  'pie',
  'venn',
  'timeline',
  'kanban',
  'activity',
  'component',
  'deployment',
  'usecase',
  'wbs',
  'free',
] as const;
export type Kind = (typeof KINDS)[number];

export interface ActivationSpan {
  /** participant id as written in the Mermaid source */
  on: string;
  /** inclusive message indices (0-based, in source order) */
  from: number;
  to: number;
}

/** Finer checks for files where counts alone would miss a mangled import. */
export interface Detail {
  /** sequence: combined fragments (alt, opt, loop, par, critical, break, rect) */
  fragments?: number;
  /** sequence: notes */
  notes?: number;
  /** sequence: activation bars, each with its message range */
  activations?: ActivationSpan[];
  /** class: member rows per class id (fields plus methods) */
  members?: Record<string, number>;
  /** node id (as written) to the label a correct import shows */
  labels?: Record<string, string>;
}

export interface ManifestEntry {
  id: string;
  /** relative to corpus/ */
  path: string;
  format: 'mermaid' | 'json' | 'plantuml';
  kind: Kind;
  /** see README "Counting rules" for what each number means per kind */
  nodes?: number;
  edges?: number;
  groups?: number;
  detail?: Detail;
  tags: string[];
  description: string;
  source: string;
  licence: string;
  /**
   * What the corpus tests hold the file to. `import`: `fromMermaid` (or,
   * for a PlantUML file, `fromPlantUML`) reads it into a document with
   * these counts and `detail`. `unsupported`: the
   * Mermaid type is recognised but not read yet. `valid`: a JSON document
   * that `validateDoc` accepts and `coerceDoc` returns unchanged.
   */
  expect: 'import' | 'unsupported' | 'valid';
  generated?: boolean;
}

export interface Manifest {
  version: 1;
  description: string;
  files: ManifestEntry[];
}

/** Stable key order, one entry per line. */
const KEY_ORDER: (keyof ManifestEntry)[] = [
  'id',
  'path',
  'format',
  'kind',
  'nodes',
  'edges',
  'groups',
  'detail',
  'tags',
  'description',
  'source',
  'licence',
  'expect',
  'generated',
];

export function formatManifest(m: Manifest): string {
  const lines = m.files.map(f => {
    const o: Record<string, unknown> = {};
    for (const k of KEY_ORDER) if (f[k] !== undefined) o[k] = f[k];
    return '    ' + JSON.stringify(o);
  });
  return [
    '{',
    `  "version": ${m.version},`,
    `  "description": ${JSON.stringify(m.description)},`,
    '  "files": [',
    lines.join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n');
}
