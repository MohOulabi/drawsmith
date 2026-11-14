import { writeFile } from 'node:fs/promises';
import { renderDiagram } from '@drawsmith/core/render';

// input: a Drawsmith document, its JSON text, or Mermaid text
export async function saveRefund(input: string): Promise<void> {
  const result = await renderDiagram(input, { colors: 'page' });
  if (result.status === 'ok') await writeFile('refund.svg', result.svg);
}
