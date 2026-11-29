/**
 * A PDF read back by pdf.js (a dev dependency, never loaded by the
 * package's entries): its text as pdf.js extracts it, its links and its
 * information, for the tests.
 */

interface PdfJs {
  getDocument(src: { data: Uint8Array; verbosity: number }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{
        getTextContent(): Promise<{ items: { str: string }[] }>;
        getAnnotations(): Promise<
          {
            subtype: string;
            url?: string;
            rect: number[];
            quadPoints?: unknown;
          }[]
        >;
        view: number[];
        userUnit: number;
      }>;
      getMetadata(): Promise<{ info: Record<string, unknown> }>;
    }>;
  };
}

let pdfjs: Promise<PdfJs> | undefined;

function load(): Promise<PdfJs> {
  pdfjs ??= import(
    'pdfjs-dist/legacy/build/pdf.mjs'
  ) as unknown as Promise<PdfJs>;
  return pdfjs;
}

/** What pdf.js reads from the first page of a PDF. */
export async function readPdf(bytes: Uint8Array): Promise<{
  pages: number;
  text: string[];
  links: { url: string; rect: number[]; quadPoints?: unknown }[];
  info: Record<string, unknown>;
  view: number[];
}> {
  const lib = await load();
  const doc = await lib.getDocument({ data: bytes.slice(), verbosity: 0 })
    .promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  const annotations = await page.getAnnotations();
  return {
    pages: doc.numPages,
    text: content.items.map(i => i.str).filter(s => s.trim()),
    links: annotations
      .filter(a => a.subtype === 'Link')
      .map(a => ({
        url: a.url ?? '',
        rect: a.rect,
        ...(a.quadPoints ? { quadPoints: a.quadPoints } : {}),
      })),
    info: (await doc.getMetadata()).info,
    view: page.view,
  };
}
