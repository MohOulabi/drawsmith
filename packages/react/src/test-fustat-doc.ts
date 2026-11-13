import type { DiagramDoc } from '@drawsmith/core';

/** A diagram with blocks in Fustat Variable, a host's own font (Latin,
 *  Arabic, a weight it has no face for, the `mono` key) beside one in the
 *  default font. */
export const FUSTAT_DOC: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    {
      id: 'f',
      label: 'Payment service and its ledger of record',
      style: { font: 'Fustat Variable' },
    },
    { id: 'a', label: 'خدمة الدفع', style: { font: 'Fustat Variable' } },
    {
      id: 'b',
      label: 'Ledger',
      style: { font: 'Fustat Variable', fontWeight: 600 },
    },
    {
      id: 'm',
      label: 'Payment service and its ledger of record',
      style: { font: 'mono' },
    },
    { id: 'd', label: 'Payment service and its ledger of record' },
  ],
  edges: [
    { id: 'e1', from: 'f', to: 'a' },
    { id: 'e2', from: 'a', to: 'd' },
  ],
};

/** Node boxes as sizes, for comparing drawings. */
export function sizesOf(
  nodes: readonly { id: string; w: number; h: number }[]
): { id: string; w: number; h: number }[] {
  return nodes.map(({ id, w, h }) => ({ id, w, h }));
}

/** The ids of the `font-face-missing` notes in a list. */
export function faceNotes(
  list: readonly { code: string; id?: string }[]
): (string | undefined)[] {
  return list.filter(n => n.code === 'font-face-missing').map(n => n.id);
}
