import type { DiagramDoc } from '@drawsmith/core';
import { toDrawio } from '@drawsmith/core/drawio/write';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import type { Format, Said } from './read-diagram';

/** One file the page offers to download. */
export interface Written {
  format: Format | 'JSON';
  file: string;
  type: string;
  text: string;
  lost: Said[];
}

function said(w: { code: string; message: string; id?: string }): Said {
  return { code: w.code, message: w.message, ...(w.id ? { where: w.id } : {}) };
}

// [!mark write:28]
export async function writeDiagram(doc: DiagramDoc): Promise<Written[]> {
  const mermaid = toMermaid(doc); // [!note Written as the Mermaid type the document was read from, when it was.]
  const drawio = await toDrawio(doc); // [!note Lays the diagram out first, so every box is where the picture draws it.]
  const files: Written[] = [
    {
      format: 'Mermaid',
      file: 'diagram.mmd',
      type: 'text/plain',
      text: mermaid.text,
      lost: mermaid.warnings.map(said),
    },
    {
      format: 'draw.io',
      file: 'diagram.drawio',
      type: 'application/xml',
      text: drawio.text,
      lost: drawio.warnings.map(said),
    },
    {
      format: 'JSON',
      file: 'diagram.drawsmith.json',
      type: 'application/json',
      text: `${JSON.stringify(doc, null, 2)}\n`, // [!note The document itself, which keeps everything.]
      lost: [],
    },
  ];
  return files;
}
