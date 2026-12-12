/*
 * Pages of drawing written out as a whole file: the catalog, each page
 * with its resources, the forms of its transparency groups and its links,
 * the fonts once for every page, the outline, and the information
 * dictionary. Nothing in it depends on the time or the machine unless a
 * date is given, and `/ID` is a hash of the file, so the same drawing
 * gives the same bytes everywhere.
 */
import type { XmlElement } from '../flatten/xml';
import type { DrawnPage, PageLink } from './draw';
import { latin1, name, num, nums, text } from './format';
import type { PageLayout } from './page';
import { PdfWriter, ref } from './writer';

/** Fonts as the document writes them: each named key gets its objects
 *  written and gives the font dictionary's number. */
export interface FontWriter {
  write(writer: PdfWriter, key: string): number;
}

/** What the file says about itself. */
export interface DocumentInfo {
  title: string;
  /** A language tag for `/Lang`, or empty for none. */
  lang: string;
  /** Written as `/CreationDate` and `/ModDate` when given. */
  date?: Date | undefined;
  /** One bookmark a page, in page order, each opening its page. Absent:
   *  no outline. */
  outline?: readonly string[] | undefined;
}

/** One page to write: what was drawn and where it goes. */
export interface WrittenPage {
  drawn: DrawnPage;
  layout: PageLayout;
}

/** Where a link goes: the index of a page of the file to jump to, `null`
 *  to leave the link out, or undefined to open its address. */
export type LinkTarget = (
  href: string,
  page: number
) => number | null | undefined;

/** The SVG's own title, from its `<title>` element. */
export function svgTitle(root: XmlElement): string {
  for (const c of root.children)
    if (c.kind === 'element' && c.name === 'title')
      return c.children
        .map(t => (t.kind === 'text' ? t.text : ''))
        .join('')
        .trim();
  return '';
}

function pdfDate(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `D:${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

/** A link's URI as PDF holds it: seven-bit ASCII, anything else
 *  percent-encoded as UTF-8. */
function asciiUri(href: string): string {
  let out = '';
  for (const ch of href) {
    const c = ch.codePointAt(0) as number;
    out +=
      c > 0x20 && c < 0x7f
        ? ch
        : [...new TextEncoder().encode(ch)]
            .map(b => `%${b.toString(16).toUpperCase().padStart(2, '0')}`)
            .join('');
  }
  return out;
}

/** A link's annotation: to its address, or with `dest`, to a page of
 *  the file. */
function annotation(link: PageLink, dest?: string): string {
  const quad = link.quad ? ` /QuadPoints [${nums(link.quad)}]` : '';
  const goes =
    dest !== undefined
      ? `/Dest ${dest}`
      : `/A <</Type /Action /S /URI /URI ${text(asciiUri(link.href))}>>`;
  return `<</Type /Annot /Subtype /Link /Rect [${nums(link.rect)}]${quad} /Border [0 0 0] /F 4 ${goes}>>`;
}

/** A destination showing the whole of a page. */
function fitPage(page: number): string {
  return `[${ref(page)} /Fit]`;
}

/** A SHA-256 of the file's bytes, cut to 16 bytes, for `/ID`. */
async function fileId(body: Uint8Array): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    body as Uint8Array<ArrayBuffer>
  );
  return new Uint8Array(digest).slice(0, 16);
}

/**
 * Writes the whole file. Objects are numbered in one order: the catalog,
 * the page tree, the first page, the information dictionary, the other
 * pages, then each page's own objects with the fonts where a page first
 * names them, then the outline, so a file of one page is numbered as it
 * always was.
 */
export async function writeDocument(
  pages: readonly WrittenPage[],
  info: DocumentInfo,
  fonts: FontWriter | undefined,
  target?: LinkTarget
): Promise<Uint8Array<ArrayBuffer>> {
  const w = new PdfWriter();
  const catalog = w.alloc();
  const tree = w.alloc();
  const first = w.alloc();
  const infoRef = w.alloc();
  const pageRefs = [first, ...pages.slice(1).map(() => w.alloc())];
  pages.forEach(({ drawn, layout }, index) => {
    const page = pageRefs[index] as number;
    const resources = w.alloc();
    const contents = w.alloc();
    w.stream(contents, '', latin1(drawn.content.text()));
    const forms = drawn.resources.forms.map(f => {
      const n = w.alloc();
      w.stream(
        n,
        `/Type /XObject /Subtype /Form /BBox [${nums(f.bbox)}] /Group <</S /Transparency /CS /DeviceRGB /I true>> /Resources ${ref(resources)}`,
        latin1(f.content.text())
      );
      return `${name(f.name)} ${ref(n)}`;
    });
    const states = [...drawn.resources.states.values()].map(s => {
      const n = w.alloc();
      w.put(n, `<</Type /ExtGState /ca ${num(s.ca)} /CA ${num(s.CA)}>>`);
      return `${name(s.name)} ${ref(n)}`;
    });
    const shadings = [...drawn.resources.shadings.values()].map(sh => {
      const n = w.alloc();
      const rgb = (c: { r: number; g: number; b: number }) =>
        nums([c.r, c.g, c.b].map(v => Math.min(1, Math.max(0, v))));
      w.put(
        n,
        `<</ShadingType 2 /ColorSpace /DeviceRGB /Coords [${nums(sh.coords)}] /Function <</FunctionType 2 /Domain [0 1] /C0 [${rgb(sh.c0)}] /C1 [${rgb(sh.c1)}] /N 1>> /Extend [true true]>>`
      );
      return `${name(sh.name)} ${ref(n)}`;
    });
    const fontEntries: string[] = [];
    if (fonts)
      for (const f of drawn.resources.fonts.values())
        fontEntries.push(`${name(f.name)} ${ref(fonts.write(w, f.key))}`);
    w.put(
      resources,
      `<<${states.length ? `/ExtGState <<${states.join(' ')}>> ` : ''}${shadings.length ? `/Shading <<${shadings.join(' ')}>> ` : ''}${forms.length ? `/XObject <<${forms.join(' ')}>> ` : ''}${fontEntries.length ? `/Font <<${fontEntries.join(' ')}>> ` : ''}/ProcSet [/PDF /Text]>>`
    );
    const annots: string[] = [];
    for (const l of drawn.links) {
      const to = target?.(l.href, index);
      if (to === null) continue;
      const dest =
        to === undefined ? undefined : fitPage(pageRefs[to] as number);
      const n = w.alloc();
      w.put(n, annotation(l, dest));
      annots.push(ref(n));
    }
    const box = `[0 0 ${num(layout.width)} ${num(layout.height)}]`;
    w.put(
      page,
      `<</Type /Page /Parent ${ref(tree)} /MediaBox ${box} /Resources ${ref(resources)} /Contents ${ref(contents)}` +
        (layout.userUnit !== 1 ? ` /UserUnit ${num(layout.userUnit)}` : '') +
        (annots.length ? ` /Annots [${annots.join(' ')}]` : '') +
        ' /Group <</S /Transparency /CS /DeviceRGB>>>>'
    );
  });
  w.put(
    tree,
    `<</Type /Pages /Kids [${pageRefs.map(ref).join(' ')}] /Count ${pages.length}>>`
  );
  const outline = info.outline?.length
    ? writeOutline(w, info.outline, pageRefs)
    : undefined;
  w.put(
    catalog,
    `<</Type /Catalog /Pages ${ref(tree)}` +
      (outline !== undefined
        ? ` /Outlines ${ref(outline)} /PageMode /UseOutlines`
        : '') +
      (info.lang ? ` /Lang ${text(info.lang)}` : '') +
      (info.title ? ' /ViewerPreferences <</DisplayDocTitle true>>' : '') +
      '>>'
  );
  const date = info.date ? pdfDate(info.date) : undefined;
  w.put(
    infoRef,
    '<<' +
      (info.title ? `/Title ${text(info.title)} ` : '') +
      '/Producer (Drawsmith)' +
      (date ? ` /CreationDate (${date}) /ModDate (${date})` : '') +
      '>>'
  );
  return w.finish(catalog, infoRef, fileId);
}

/** The outline: one bookmark a page, flat, each opening its page whole.
 *  Gives the outline dictionary's number. */
function writeOutline(
  w: PdfWriter,
  titles: readonly string[],
  pageRefs: readonly number[]
): number {
  const root = w.alloc();
  const items = titles.map(() => w.alloc());
  items.forEach((n, i) => {
    const prev = items[i - 1];
    const next = items[i + 1];
    w.put(
      n,
      `<</Title ${text(titles[i] as string)} /Parent ${ref(root)}` +
        (prev !== undefined ? ` /Prev ${ref(prev)}` : '') +
        (next !== undefined ? ` /Next ${ref(next)}` : '') +
        ` /Dest ${fitPage(pageRefs[i] as number)}>>`
    );
  });
  w.put(
    root,
    `<</Type /Outlines /First ${ref(items[0] as number)} /Last ${ref(items[items.length - 1] as number)} /Count ${items.length}>>`
  );
  return root;
}
