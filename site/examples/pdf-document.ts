import { writeFile } from 'node:fs/promises';
import { renderDiagramPdf } from '@drawsmith/export/pdf';

// A PDF on a server or in a build step: Mermaid in, bytes out, on an A4
// sheet. The text is set in the bundled fonts and can be searched and
// copied. It never throws: a problem comes back as a status with the
// reason, and what the PDF could not set is in the warnings.
export async function savePdf(source: string, file: string): Promise<void> {
  const result = await renderDiagramPdf(source, {
    colors: 'light',
    paper: { size: 'a4', margin: 36 },
  });
  if (result.status !== 'ok') throw new Error(`not drawn: ${result.status}`);
  for (const warning of result.warnings) console.warn(warning.message);
  await writeFile(file, result.pdf);
}
