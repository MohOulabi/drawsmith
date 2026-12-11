/**
 * Reading a draw.io file up to the chosen page: its pages, which one is
 * read, and that page read into a document when it is not compressed, or
 * its compressed content and the way to finish once it is inflated. The
 * whole of it is synchronous; only inflating waits.
 */
import type { DiagramDoc } from '../model/types';
import { readPage } from './read';
import { type DrawioWarning, WarningList } from './warnings';
import { childNamed, readXml, type XmlElement } from './xml';

/** Options for `fromDrawio`. */
export interface DrawioOptions {
  /**
   * The page to read: its place among the file's pages, from 0, or its
   * name. Absent, or a page the file does not have: the first page (the
   * second case with a `page-not-found` warning).
   */
  page?: number | string;
}

/** A font a draw.io file asks for: a family its shapes and lines name,
 *  and where the file says to get it. Nothing is ever fetched: a host that
 *  wants the font loads it itself, from a source it chooses to trust. */
export interface DrawioFont {
  /** The family as the file names it (`Recursive`). */
  family: string;
  /** Where the file says the font comes from, when it says (draw.io's
   *  `fontSource`, such as a Google Fonts stylesheet). Only an `http` or
   *  `https` address that passes the check links pass is kept. */
  source?: string;
  /** How many shapes, groups and lines use it. */
  count: number;
}

/** One page of a draw.io file. */
export interface DrawioPage {
  /** Its place among the file's pages, from 0. */
  index: number;
  /** Its name as draw.io shows it on the page's tab; '' when it has
   *  none. */
  name: string;
}

/** A page that was read into a document. */
export interface DrawioImported {
  status: 'ok';
  /** A valid document with every node placed, as the page had it.
   *  `coerceDoc` returns it unchanged. */
  doc: DiagramDoc;
  /** What was approximated, left out or repaired, in the order met. */
  warnings: DrawioWarning[];
  /** The page read. */
  page: DrawioPage;
  /** Every page of the file, in order. */
  pages: DrawioPage[];
  /** The fonts the page's shapes, groups and lines name, each family
   *  once, in the order met, with the source the file gives; empty when
   *  they name none but draw.io's default. Never fetched. */
  fonts: DrawioFont[];
}

/** XML that is not a draw.io diagram, such as a shape library or another
 *  program's file. */
export interface DrawioUnsupported {
  status: 'unsupported';
  /** The name of the XML's first element (`mxlibrary`, `svg`). */
  root: string;
  warnings: DrawioWarning[];
}

/** No diagram: no text, or text that is not XML. */
export interface DrawioEmpty {
  status: 'empty';
  /** `empty` when there is no text; `not-drawio` when there is text but no
   *  XML in it. */
  reason: 'empty' | 'not-drawio';
  warnings: DrawioWarning[];
}

/** What `fromDrawio` gives. */
export type DrawioResult = DrawioImported | DrawioUnsupported | DrawioEmpty;

/** A file's pages, and how to finish reading the one chosen. */
export type Started =
  | { done: DrawioResult }
  | {
      /** The chosen page's compressed content. */
      compressed: string;
      finish(xml: string | null, why?: string): DrawioResult;
    };

/**
 * Reads the text of a draw.io file as far as it can without inflating:
 * the whole result for an uncompressed page, or the compressed content of
 * the chosen page with the way to finish. Never throws.
 */
export function startDrawio(
  text: string,
  options: DrawioOptions = {}
): Started {
  const w = new WarningList();
  try {
    return start(text, options, w);
  } catch (error) {
    return { done: failed(w, error) };
  }
}

/** The result of a read that failed where it should not have. */
export function failed(w: WarningList, error: unknown): DrawioEmpty {
  w.add(
    'internal-error',
    `The import failed: ${error instanceof Error ? error.message : String(error)}.`
  );
  return { status: 'empty', reason: 'not-drawio', warnings: w.done() };
}

/** A file's page elements and pages, or the whole result when there is
 *  nothing more to read. */
export type Opened =
  | { done: DrawioUnsupported | DrawioEmpty }
  | { pageEls: XmlElement[]; pages: DrawioPage[] };

/** Reads the text as far as its pages: what each `<diagram>` is and is
 *  called. Shared by reading one page and reading the file whole. */
export function openDrawio(text: string, w: WarningList): Opened {
  let source = text.trim();
  if (source === '')
    return { done: { status: 'empty', reason: 'empty', warnings: w.done() } };
  // draw.io's clipboard holds the XML URI-encoded.
  if (/^%3C/i.test(source))
    try {
      source = decodeURIComponent(source).trim();
    } catch {
      // Left as it is: it is then not XML.
    }
  if (!source.startsWith('<'))
    return {
      done: { status: 'empty', reason: 'not-drawio', warnings: w.done() },
    };
  const xml = readXml(source);
  if (!xml.root)
    return {
      done: { status: 'empty', reason: 'not-drawio', warnings: w.done() },
    };
  if (!xml.complete)
    w.add(
      'malformed-xml',
      'The file ends early or its tags do not match; what could be read was read.'
    );
  const root = xml.root;
  let pageEls: XmlElement[];
  if (root.name === 'mxfile')
    pageEls = root.children.filter(c => c.name === 'diagram');
  else if (root.name === 'diagram' || root.name === 'mxGraphModel')
    pageEls = [root];
  else
    return {
      done: {
        status: 'unsupported',
        root: root.name.slice(0, 64),
        warnings: w.done(),
      },
    };
  const pages: DrawioPage[] = pageEls.map((el, index) => ({
    index,
    name: (el.attrs.get('name') ?? '').slice(0, 200),
  }));
  return { pageEls, pages };
}

/** Where a page's model is: read already, compressed, or absent. */
export type PageContent =
  | { model: XmlElement }
  | { compressed: string }
  | { empty: true };

/** The model of a page element, or its compressed content. */
export function pageContent(pageEl: XmlElement): PageContent {
  if (pageEl.name === 'mxGraphModel') return { model: pageEl };
  const model = childNamed(pageEl, 'mxGraphModel');
  if (model) return { model };
  const content = pageEl.text.trim();
  return content === '' ? { empty: true } : { compressed: content };
}

/** The model inside a page's inflated text, or null with a
 *  `page-unreadable` warning; `why` says why it could not be inflated. */
export function inflatedModel(
  inflated: string | null,
  why: string | undefined,
  page: DrawioPage,
  w: WarningList
): XmlElement | null {
  const unreadable = (reason: string): null => {
    w.add(
      'page-unreadable',
      `The page "${page.name}" is compressed and could not be read: ${reason}.`,
      undefined,
      'warning',
      { page: page.name }
    );
    return null;
  };
  if (inflated === null) return unreadable(why ?? 'unknown');
  const inner = readXml(inflated.trim());
  if (!inner.complete)
    w.add(
      'malformed-xml',
      `The page "${page.name}" ends early or its tags do not match; what could be read was read.`,
      undefined,
      'warning',
      { page: page.name }
    );
  if (inner.root?.name !== 'mxGraphModel')
    return unreadable('it does not hold a diagram');
  return inner.root;
}

/** The document of a page with nothing in it. */
export function emptyPageDoc(): DiagramDoc {
  return { version: 1, notation: { name: 'drawio' }, nodes: [], edges: [] };
}

function start(text: string, options: DrawioOptions, w: WarningList): Started {
  const opened = openDrawio(text, w);
  if ('done' in opened) return opened;
  const { pageEls, pages } = opened;
  const empty = (page: DrawioPage): DrawioImported => ({
    status: 'ok',
    doc: emptyPageDoc(),
    warnings: w.done(),
    page,
    pages,
    fonts: [],
  });
  if (pageEls.length === 0) return { done: empty({ index: 0, name: '' }) };

  let index = 0;
  const wanted = options.page;
  if (wanted !== undefined) {
    const found =
      typeof wanted === 'number'
        ? Number.isInteger(wanted) && wanted >= 0 && wanted < pages.length
          ? wanted
          : -1
        : pages.findIndex(p => p.name === wanted);
    if (found >= 0) index = found;
    else
      w.add(
        'page-not-found',
        `The file has no page ${typeof wanted === 'number' ? wanted : `named "${wanted.slice(0, 60)}"`}; the first page was read.`,
        undefined,
        'warning',
        { page: String(wanted).slice(0, 60) }
      );
  }
  const page = pages[index] as DrawioPage;
  if (pages.length > 1) {
    const others = pages.filter(p => p.index !== index);
    w.add(
      'other-pages',
      `The file has ${pages.length} pages; "${page.name}" was read, and ${others
        .slice(0, 8)
        .map(p => `"${p.name}"`)
        .join(
          ', '
        )}${others.length > 8 ? ` and ${others.length - 8} more` : ''} ${others.length === 1 ? 'was' : 'were'} not.`,
      undefined,
      'warning',
      { count: pages.length, page: page.name }
    );
  }
  const finishWith = (model: XmlElement): DrawioImported => {
    const fonts: DrawioFont[] = [];
    const doc = readPage(model, w, fonts);
    return { status: 'ok', doc, warnings: w.done(), page, pages, fonts };
  };
  const content = pageContent(pageEls[index] as XmlElement);
  if ('model' in content) return { done: finishWith(content.model) };
  if ('empty' in content) return { done: empty(page) };
  return {
    compressed: content.compressed,
    finish(inflated, why) {
      try {
        const model = inflatedModel(inflated, why, page, w);
        return model ? finishWith(model) : empty(page);
      } catch (error) {
        return failed(w, error);
      }
    },
  };
}
