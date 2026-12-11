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

interface PdfJsRef {
  num: number;
  gen: number;
}

interface PdfJsDoc {
  numPages: number;
  getPage(n: number): Promise<{
    view: number[];
    getAnnotations(): Promise<
      { subtype: string; url?: string; dest?: unknown }[]
    >;
  }>;
  getPageIndex(ref: PdfJsRef): Promise<number>;
  getOutline(): Promise<{ title: string; dest: unknown }[] | null>;
}

/** The page a destination opens, counted from 0. */
async function destPage(doc: PdfJsDoc, dest: unknown): Promise<number> {
  const first = Array.isArray(dest) ? (dest[0] as PdfJsRef) : undefined;
  return first ? doc.getPageIndex(first) : -1;
}

/** What pdf.js reads from every page of a PDF: each page's size and
 *  links (an address, or the page a jump opens, counted from 0), and the
 *  outline's bookmarks with the page each opens. */
export async function readPdfPages(bytes: Uint8Array): Promise<{
  pages: {
    view: number[];
    links: ({ url: string } | { page: number })[];
  }[];
  outline: { title: string; page: number }[];
}> {
  const lib = await load();
  const doc = (await lib.getDocument({ data: bytes.slice(), verbosity: 0 })
    .promise) as unknown as PdfJsDoc;
  const pages: {
    view: number[];
    links: ({ url: string } | { page: number })[];
  }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const links: ({ url: string } | { page: number })[] = [];
    for (const a of await page.getAnnotations())
      if (a.subtype === 'Link')
        links.push(
          a.dest !== undefined
            ? { page: await destPage(doc, a.dest) }
            : { url: a.url ?? '' }
        );
    pages.push({ view: page.view, links });
  }
  const outline: { title: string; page: number }[] = [];
  for (const item of (await doc.getOutline()) ?? [])
    outline.push({ title: item.title, page: await destPage(doc, item.dest) });
  return { pages, outline };
}
