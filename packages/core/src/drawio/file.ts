/**
 * Reading every page of a draw.io file into a file of pages: what
 * `fromDrawio` does for one `<diagram>`, done for each in turn, with
 * links between pages kept as `#page=<id>`.
 */
import { pageIds } from '../file/limits';
import type { DiagramFile, DiagramPage } from '../file/types';
import type { DiagramDoc } from '../model/types';
import { inflatePage } from './inflate';
import { readPage } from './read';
import {
  type DrawioEmpty,
  type DrawioFont,
  type DrawioPage,
  type DrawioUnsupported,
  emptyPageDoc,
  failed,
  inflatedModel,
  openDrawio,
  pageContent,
} from './start';
import { type DrawioWarning, WarningList } from './warnings';
import type { XmlElement } from './xml';

/** A draw.io file read whole. */
export interface DrawioFileImported {
  status: 'ok';
  /** A valid file with a page for each of the draw.io file's pages, in
   *  order, each a document with every node placed. A page keeps the id
   *  draw.io gave it when that is a page id and no page before has it,
   *  else it is `page:<n>`, and keeps its name. `coerceFile` returns it
   *  unchanged. */
  file: DiagramFile;
  /** What was approximated, left out or repaired, in the order met. A
   *  warning about one page carries its name as `page` and its id in the
   *  file as `pageId`. */
  warnings: DrawioWarning[];
  /** Every page of the draw.io file, in order: the same pages as
   *  `file.pages`. */
  pages: DrawioPage[];
  /** The fonts any page names, each family once with its count over the
   *  whole file, in the order met. Never fetched. */
  fonts: DrawioFont[];
}

/** What `fromDrawioFile` gives. */
export type DrawioFileResult =
  | DrawioFileImported
  | DrawioUnsupported
  | DrawioEmpty;

/**
 * Reads every page of a draw.io (diagrams.net) file, compressed or not,
 * into a file of pages, as draw.io shows them in tabs. Each page is read
 * as `fromDrawio` reads one, with the same warnings, and a link from a
 * shape to another page of the file (draw.io's `data:page/id,…`) becomes
 * `#page=<id>`, the link to that page in the file. It never throws and
 * never rejects, whatever the text.
 *
 * - The text may be a whole `.drawio` file, one page or draw.io's
 *   clipboard text, as for `fromDrawio`. A file with no page gives a file
 *   of one empty page.
 * - Fonts are gathered over the whole file.
 */
export async function fromDrawioFile(text: string): Promise<DrawioFileResult> {
  const w = new WarningList();
  try {
    const opened = openDrawio(text, w);
    if ('done' in opened) return opened.done;
    const { pageEls, pages } = opened;
    if (pageEls.length === 0)
      return {
        status: 'ok',
        file: { version: 1, pages: [{ id: 'page:1', doc: emptyPageDoc() }] },
        warnings: w.done(),
        pages: [{ index: 0, name: '' }],
        fonts: [],
      };
    const ids = pageIds(pageEls.map(el => el.attrs.get('id')));
    // Each draw.io id names its first page, as draw.io follows a link.
    const byDrawioId = new Map<string, string>();
    pageEls.forEach((el, i) => {
      const raw = el.attrs.get('id');
      if (raw !== undefined && !byDrawioId.has(raw))
        byDrawioId.set(raw, ids[i] as string);
    });
    const fonts: DrawioFont[] = [];
    const filePages: DiagramPage[] = [];
    for (let i = 0; i < pageEls.length; i++) {
      const page = pages[i] as DrawioPage;
      const id = ids[i] as string;
      const from = w.list.length;
      const doc = await readOne(pageEls[i] as XmlElement, page, w, byDrawioId);
      for (let k = from; k < w.list.length; k++) {
        const warning = w.list[k] as DrawioWarning;
        warning.page ??= page.name;
        warning.pageId = id;
      }
      filePages.push({
        id,
        ...(page.name === '' ? {} : { name: page.name }),
        doc: doc.doc,
      });
      for (const font of doc.fonts) {
        const known = fonts.find(f => f.family === font.family);
        if (known) known.count += font.count;
        else fonts.push({ ...font });
      }
    }
    return {
      status: 'ok',
      file: { version: 1, pages: filePages },
      warnings: w.done(),
      pages,
      fonts,
    };
  } catch (error) {
    return failed(w, error);
  }
}

/** One page read into a document, inflating it when it is compressed. */
async function readOne(
  pageEl: XmlElement,
  page: DrawioPage,
  w: WarningList,
  links: ReadonlyMap<string, string>
): Promise<{ doc: DiagramDoc; fonts: DrawioFont[] }> {
  const fonts: DrawioFont[] = [];
  const content = pageContent(pageEl);
  let model: XmlElement | null = null;
  if ('model' in content) model = content.model;
  else if ('compressed' in content) {
    const inflated = await inflatePage(content.compressed);
    model = inflated.ok
      ? inflatedModel(inflated.text, undefined, page, w)
      : inflatedModel(null, inflated.why, page, w);
  }
  return model
    ? { doc: readPage(model, w, fonts, links), fonts }
    : { doc: emptyPageDoc(), fonts };
}
