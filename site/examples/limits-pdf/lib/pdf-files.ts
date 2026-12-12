import { join } from 'node:path';
import type { DiagramFile } from '@drawsmith/core/file';
import { renderDiagramPdf } from '@drawsmith/export/pdf';

// A wide diagram as large as it is: the page is the diagram's own size.
// [!mark own-size:3]
export function pdfAtItsOwnSize(source: string) {
  return renderDiagramPdf(source, { paper: 'fit' });
}

// A file of pages whose links are checked before it is sent: a link to a
// page the file does not have is named, with the page it is on.
// [!mark links:10]
export async function pdfWithLinksChecked(file: DiagramFile) {
  const result = await renderDiagramPdf(file, { paper: 'a4' });
  if (result.status !== 'ok') return result;
  const broken = result.warnings
    .filter(w => w.code === 'page-link-missing')
    .map(w => `${w.page}: ${w.message}`);
  if (broken.length)
    // [!note Link to a page as #page= and the id it has in the file.]
    throw new Error(`Links that go nowhere:\n${broken.join('\n')}`);
  return result;
}

// Text in your own font: a TrueType file is cut down to the letters used.
// [!mark own-font:7]
export function pdfInYourFont(source: string) {
  return renderDiagramPdf(source, {
    fallbackFonts: [
      // [!note An .otf file with PostScript outlines would be embedded whole.]
      join(process.cwd(), 'fonts/NotoSansJP-Regular.ttf'),
    ],
  });
}
