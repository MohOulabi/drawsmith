/**
 * Shared by the Mermaid tests only; nothing in the entry imports this.
 */
import { expect } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { validateDoc } from '../schema';
import { here, listFiles, readText } from '../schema/test-files';
import type { FromMermaidResult, MermaidImported } from './from-mermaid';

export const CORPUS: string = here('../../../../corpus');

/** One manifest entry, as far as these tests read it. */
export interface ManifestEntry {
  path: string;
  format: 'mermaid' | 'json' | 'plantuml';
  kind: string;
  /** `import`, `unsupported` or `valid`; see the corpus README. */
  expect: string;
  nodes: number;
  edges: number;
  groups?: number;
  detail?: {
    labels?: Record<string, string>;
    /** Class diagrams: rows in each class's compartments. */
    members?: Record<string, number>;
    fragments?: number;
    notes?: number;
    activations?: { on: string; from: number; to: number }[];
  };
}

export function manifest(): ManifestEntry[] {
  const m = JSON.parse(readText(`${CORPUS}/manifest.json`)) as {
    files: ManifestEntry[];
  };
  return m.files;
}

/** Every Mermaid file under `corpus/mermaid/<folder>`, as
 *  `[path relative to corpus, text]`. */
export function mermaidFiles(folder: string): [string, string][] {
  return listFiles(`${CORPUS}/mermaid/${folder}`, '.mmd').map(f => [
    f.slice(CORPUS.length + 1),
    readText(f),
  ]);
}

/** The Mermaid files among the generated stress files. */
export function stressFiles(): [string, string][] {
  return listFiles(`${CORPUS}/stress`, '.mmd').map(f => [
    f.slice(CORPUS.length + 1),
    readText(f),
  ]);
}

/** Asserts the result is a document, and that the document is valid as it
 *  stands: coerceDoc changes nothing and validateDoc accepts it. */
export function expectValidDoc(r: FromMermaidResult): DiagramDoc {
  expect(r.status).toBe('ok');
  const doc = (r as MermaidImported).doc;
  const c = coerceDoc(doc);
  expect(c.notes).toEqual([]);
  expect(c.doc).toEqual(doc);
  const v = validateDoc(doc);
  expect(v.ok, JSON.stringify(v)).toBe(true);
  return doc;
}

/** What each id names in a document: a node, a group, or an edge and its
 *  ends. */
export function meanings(doc: DiagramDoc): Map<string, string> {
  const out = new Map<string, string>();
  for (const n of doc.nodes) out.set(n.id, 'node');
  for (const g of doc.groups ?? []) out.set(g.id, 'group');
  for (const e of doc.edges) out.set(e.id, `edge ${e.from} -> ${e.to}`);
  return out;
}

/**
 * Why the notes of a sequence document are in an order layout cannot
 * draw, or null. Notes in one row stack in `nodes` order, so that order
 * must never come back into a fragment after leaving it.
 */
export function noteOrderProblem(doc: DiagramDoc): string | null {
  const total = doc.edges.filter(e => e.variant === 'message').length;
  const fragments = doc.nodes.filter(
    n => n.shape === 'fragment' && n.messageRange
  );
  const rows = new Map<number, DiagramNode[]>();
  for (const n of doc.nodes) {
    if (n.shape !== 'note' || !n.lifeline || !n.messageRange) continue;
    const row = rows.get(n.messageRange.to) ?? [];
    row.push(n);
    rows.set(n.messageRange.to, row);
  }
  for (const [to, row] of rows)
    for (const f of fragments) {
      const r = f.messageRange as { from: number; to: number };
      const inside = row.map(n => {
        const m = (n.messageRange as { from: number }).from;
        return m < total && r.from <= m && m <= r.to;
      });
      const first = inside.indexOf(true);
      const last = inside.lastIndexOf(true);
      if (first >= 0 && inside.slice(first, last + 1).includes(false))
        return `the notes before message ${to} leave ${f.id} and come back`;
    }
  return null;
}
