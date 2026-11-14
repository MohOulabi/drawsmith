import { writeFile } from 'node:fs/promises';
import { renderDiagramPng } from '@drawsmith/export/node';

// A PNG on a server or in a build step: Mermaid in, bytes out, drawn by
// resvg with the bundled fonts. It never throws: a picture over the size
// limit comes back as `error` with the reason.
export async function savePng(source: string, file: string): Promise<void> {
  const result = await renderDiagramPng(source, {
    scale: 2,
    colors: 'dark',
    background: false,
  });
  if (result.status !== 'ok') throw new Error(`not drawn: ${result.status}`);
  await writeFile(file, result.png);
}
