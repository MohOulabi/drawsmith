import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import type { Lang } from './copy';
import { EDITOR_COLOURS, EDITOR_SAMPLE } from './sources';

/** The editor page's sample as a document, each node in its pigment, read
 *  when the site is built. */
export function editorSample(lang: Lang): DiagramDoc {
  const read = fromMermaid(EDITOR_SAMPLE[lang]);
  if (read.status !== 'ok') throw new Error('the editor sample did not read');
  return {
    ...read.doc,
    nodes: read.doc.nodes.map(n => {
      const color = EDITOR_COLOURS[n.id];
      return color ? { ...n, style: { ...n.style, color } } : n;
    }),
  };
}
