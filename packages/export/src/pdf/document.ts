/*
 * One page of drawing written out as a whole file: the catalog, the page
 * with its resources, the forms of its transparency groups, its fonts,
 * its links, and the information dictionary. Nothing in it depends on
 * the time or the machine unless a date is given, and `/ID` is a hash of
 * the file, so the same drawing gives the same bytes everywhere.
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
}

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

function annotation(link: PageLink): string {
  const quad = link.quad ? ` /QuadPoints [${nums(link.quad)}]` : '';
  return `<</Type /Annot /Subtype /Link /Rect [${nums(link.rect)}]${quad} /Border [0 0 0] /F 4 /A <</Type /Action /S /URI /URI ${text(asciiUri(link.href))}>>>>`;
}

/** A SHA-256 of the file's bytes, cut to 16 bytes, for `/ID`. */
async function fileId(body: Uint8Array): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    body as Uint8Array<ArrayBuffer>
  );
  return new Uint8Array(digest).slice(0, 16);
}

/** Writes the whole file. */
export async function writeDocument(
  drawn: DrawnPage,
  layout: PageLayout,
  info: DocumentInfo,
  fonts: FontWriter | undefined
): Promise<Uint8Array<ArrayBuffer>> {
  const w = new PdfWriter();
  const catalog = w.alloc();
  const pages = w.alloc();
  const page = w.alloc();
  const infoRef = w.alloc();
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
  const fontEntries: string[] = [];
  if (fonts)
    for (const f of drawn.resources.fonts.values())
      fontEntries.push(`${name(f.name)} ${ref(fonts.write(w, f.key))}`);
  w.put(
    resources,
    `<<${states.length ? `/ExtGState <<${states.join(' ')}>> ` : ''}${forms.length ? `/XObject <<${forms.join(' ')}>> ` : ''}${fontEntries.length ? `/Font <<${fontEntries.join(' ')}>> ` : ''}/ProcSet [/PDF /Text]>>`
  );
  const annots = drawn.links.map(l => {
    const n = w.alloc();
    w.put(n, annotation(l));
    return ref(n);
  });
  const box = `[0 0 ${num(layout.width)} ${num(layout.height)}]`;
  w.put(
    page,
    `<</Type /Page /Parent ${ref(pages)} /MediaBox ${box} /Resources ${ref(resources)} /Contents ${ref(contents)}` +
      (layout.userUnit !== 1 ? ` /UserUnit ${num(layout.userUnit)}` : '') +
      (annots.length ? ` /Annots [${annots.join(' ')}]` : '') +
      ' /Group <</S /Transparency /CS /DeviceRGB>>>>'
  );
  w.put(pages, `<</Type /Pages /Kids [${ref(page)}] /Count 1>>`);
  w.put(
    catalog,
    `<</Type /Catalog /Pages ${ref(pages)}` +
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
