'use client';

import {
  coerceDoc,
  type DiagramDoc,
  type Kind,
  readKindText,
} from '@drawsmith/core';
import type { DrawioFont, DrawioWarning } from '@drawsmith/core/drawio';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { DiagramFile } from '@drawsmith/core/file';
import {
  MAX_PASTE_CHARS,
  useAbilities,
  useDiagramStore,
  useImportDoc,
  useLabels,
  useViewport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { FieldProblem } from '@/components/editor/fields';
import { useFocusAfterAction } from '@/components/editor/focus-back';
import {
  type EditorLabels,
  type ImportNote,
  type ImportRepeated,
  type ImportSubject,
  useEditorLabels,
} from '@/components/editor/labels';
import { usePages } from '@/components/editor/pages';
import { ImportIcon } from '@/components/icons/import';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** One thing the importer changed or left out. */
export interface ImportWarning {
  /** The importer's sentence, whole. */
  readonly text: string;
  /** What warnings of one kind share, by which the dialog shows them as
   *  one line: the sentence without its subject and full stop. Absent:
   *  shown alone. */
  readonly kind?: string;
  /** What it is about. Present with `kind`. */
  readonly subject?: ImportSubject;
  /** Whether that is a shape, a line of the diagram, either, or a line
   *  of the text. Present with `kind`. */
  readonly of?: ImportRepeated['of'];
  /** Its code and values, for the dictionary's own sentence
   *  (`importWarningCodes`). */
  readonly note?: ImportNote;
}

/** The codes of the draw.io reader that are about a line. */
const DRAWIO_LINE_CODES: ReadonlySet<string> = new Set([
  'free-end',
  'approximate-head',
  'approximate-routing',
  'connection-point-dropped',
  'end-moved',
  'labels-joined',
]);

/** A draw.io warning, with what it is about read from its sentence: the
 *  reader starts each one about a cell with the cell's label and id, or
 *  its id alone. */
function drawioWarning(w: DrawioWarning, doc: DiagramDoc): ImportWarning {
  const note: ImportNote = {
    format: 'drawio',
    code: w.code,
    ...(w.given === undefined ? {} : { given: w.given }),
    ...(w.drawnAs === undefined ? {} : { drawnAs: w.drawnAs }),
    ...(w.count === undefined ? {} : { count: w.count }),
    ...(w.page === undefined ? {} : { page: w.page }),
  };
  const named = /^"([\s\S]+?)" \(cell [^)]*\): ([\s\S]+)$/.exec(w.message);
  const bare = named ? null : /^Cell ([^:]+): ([\s\S]+)$/.exec(w.message);
  const found = named ?? bare;
  if (!found || w.id === undefined) return { text: w.message, note };
  const id = w.id;
  const of: ImportRepeated['of'] =
    DRAWIO_LINE_CODES.has(w.code) || doc.edges.some(e => e.id === id)
      ? 'line'
      : doc.nodes.some(n => n.id === id) ||
          (doc.groups ?? []).some(g => g.id === id)
        ? 'shape'
        : 'element';
  return {
    text: w.message,
    kind: `${w.code} ${sentence(found[2] as string)}`,
    subject: named
      ? { name: found[1] as string }
      : { cell: found[1] as string },
    of,
    note,
  };
}

/** A warning of a text reader, which says where in the text it is. */
function textWarning(
  w: {
    code: string;
    message: string;
    line: number;
    column: number;
    count?: number;
  },
  format: 'mermaid' | 'plantuml'
): ImportWarning {
  return {
    text: `${w.line}:${w.column} ${w.message}`,
    kind: `${w.code} ${sentence(w.message)}`,
    subject: { line: w.line },
    of: 'text',
    note: {
      format,
      code: w.code,
      ...(w.count === undefined ? {} : { count: w.count }),
    },
  };
}

/** A warning in the dictionary's words, when it has an entry for the
 *  code: its line and what it shares with warnings of its kind. A shape
 *  drawn instead is named in the editor's words. */
function inWords(
  w: ImportWarning,
  words: Pick<EditorLabels, 'importWarningCodes' | 'importWarningAbout'>,
  shapeName: (name: string) => string
): ImportWarning {
  const note = w.note;
  const say = note && words.importWarningCodes[note.code];
  if (!note || !say) return w;
  const shaped =
    note.drawnAs !== undefined &&
    (note.code === 'approximate-shape' || note.code === 'approximate-container')
      ? { ...note, drawnAs: shapeName(note.drawnAs) }
      : note;
  const said = say(shaped);
  return {
    ...w,
    text: w.subject ? words.importWarningAbout(w.subject, said) : `${said}.`,
    ...(w.kind === undefined ? {} : { kind: `${note.code} ${said}` }),
  };
}

/** A sentence without its last full stop. */
function sentence(text: string): string {
  return text.replace(/\.$/, '');
}

/** How many names a line for repeated warnings gives before it counts the
 *  rest. */
const NAMES_SHOWN = 3;

/**
 * The dialog's lines for `warnings`: one for each warning, except that
 * warnings of one kind about two things or more are one line, in `words`,
 * with their count and the first few names, where the first of them
 * stood.
 */
export function importWarningLines(
  given: readonly ImportWarning[],
  words: Pick<
    EditorLabels,
    'importRepeated' | 'importWarningCodes' | 'importWarningAbout'
  >,
  shapeName: (name: string) => string = name => name
): string[] {
  const warnings = given.map(w => inWords(w, words, shapeName));
  const groups = new Map<string, ImportWarning[]>();
  for (const w of warnings)
    if (w.kind !== undefined) {
      const list = groups.get(w.kind);
      if (list) list.push(w);
      else groups.set(w.kind, [w]);
    }
  const out: string[] = [];
  for (const w of warnings) {
    const list = w.kind === undefined ? undefined : groups.get(w.kind);
    if (!list || list.length < 2) {
      out.push(w.text);
      continue;
    }
    if (list[0] !== w) continue;
    const subjects: ImportSubject[] = [];
    const seen = new Set<string>();
    for (const x of list) {
      const key = JSON.stringify(x.subject);
      if (x.subject && !seen.has(key)) {
        seen.add(key);
        subjects.push(x.subject);
      }
    }
    const ofs = new Set(list.map(x => x.of));
    const [one] = ofs;
    out.push(
      words.importRepeated({
        of: ofs.size === 1 && one ? one : 'element',
        count: list.length,
        kind: (w.kind as string).slice((w.kind as string).indexOf(' ') + 1),
        subjects: subjects.slice(0, NAMES_SHOWN),
        more: Math.max(0, subjects.length - NAMES_SHOWN),
      })
    );
  }
  return out;
}

/** What a text was read as. */
export type ReadImportResult =
  | {
      readonly status: 'ok';
      /** How it was written: `kind` is text a kind given read with its
       *  own `read`. */
      readonly format: 'mermaid' | 'json' | 'drawio' | 'plantuml' | 'kind';
      /** The diagram's type: the Mermaid or PlantUML type read, or the
       *  document's `kind` (`free` when it has none). */
      readonly kind: string;
      readonly doc: DiagramDoc;
      /** What the importer changed or left out, one for each thing, in
       *  its own words. */
      readonly warnings: readonly ImportWarning[];
      /** For a draw.io file: the fonts it asks for, as the reader lists
       *  them. Never fetched. */
      readonly fonts?: readonly DrawioFont[];
    }
  /** A file of several pages: our own JSON with pages, or a draw.io file
   *  of more than one page, read whole. Given only when `readImport` is
   *  asked to read files. */
  | {
      readonly status: 'file';
      readonly format: 'json' | 'drawio';
      readonly file: DiagramFile;
      readonly warnings: readonly ImportWarning[];
      readonly fonts?: readonly DrawioFont[];
    }
  /** Mermaid of a type that cannot be drawn, `keyword` as written; or,
   *  with `format: 'plantuml'`, PlantUML of a type that is not read, with
   *  the type as `keyword`. */
  | {
      readonly status: 'unsupported';
      readonly keyword: string;
      readonly format?: 'plantuml';
    }
  /** XML that is not a draw.io diagram; `root` is its first element. */
  | { readonly status: 'other-xml'; readonly root: string }
  /** No diagram in it. */
  | { readonly status: 'empty' }
  /** It starts as JSON does but is not JSON. */
  | { readonly status: 'invalid' }
  /** Longer than a paste may be. */
  | { readonly status: 'too-large' };

/** What `readImport` is asked besides the text. */
export interface ReadImportOptions {
  /** Read files of pages whole: our own JSON with `pages`, read by this
   *  function (as `coerceFile` reads it), and every page of a draw.io
   *  file. Absent: a document is read, and a draw.io file's first page
   *  with a warning that names the others. */
  readFile?: (value: unknown) => DiagramFile;
}

/** Whether `value` holds pages and no nodes, as a file does. */
function looksLikeFile(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { pages?: unknown }).pages) &&
    !Object.hasOwn(value, 'nodes')
  );
}

/**
 * Reads text as Drawsmith JSON (when it starts with `{`), as the text of
 * the first of `kinds` whose `read` takes it, as a draw.io
 * diagram (when it starts with `<`, or with `%3C` as draw.io copies it),
 * as PlantUML (when a line starts with `@start`), or as Mermaid, found
 * inside prose or a fence as a chat reply holds it; the draw.io reader,
 * and the PlantUML or Mermaid reader for the type in hand, are loaded
 * only then. Never throws.
 */
export async function readImport(
  text: string,
  kinds?: readonly Kind[],
  options: ReadImportOptions = {}
): Promise<ReadImportResult> {
  if (text.length > MAX_PASTE_CHARS) return { status: 'too-large' };
  const trimmed = text.trim();
  if (!trimmed) return { status: 'empty' };
  if (trimmed.startsWith('{')) {
    let value: unknown;
    try {
      value = JSON.parse(trimmed);
    } catch {
      return { status: 'invalid' };
    }
    if (options.readFile && looksLikeFile(value)) {
      const file = options.readFile(value);
      if (file.pages.length > 1)
        return { status: 'file', format: 'json', file, warnings: [] };
      value = (file.pages[0] as DiagramFile['pages'][number]).doc;
    }
    const { doc, notes } = coerceDoc(value);
    if (doc.nodes.length + (doc.groups?.length ?? 0) === 0)
      return { status: 'empty' };
    return {
      status: 'ok',
      format: 'json',
      kind: doc.kind ?? 'free',
      doc,
      warnings: notes.map(n => ({
        text: n.message,
        note: { format: 'json', code: n.code, path: n.path },
      })),
    };
  }
  const own = readKindText(text, kinds);
  if (own)
    return {
      status: 'ok',
      format: 'kind',
      kind: own.kind.name,
      doc: own.doc,
      warnings: own.warnings.map(w => ({
        text: w.line === undefined ? w.message : `${w.line} ${w.message}`,
      })),
    };
  if (/^(<|%3C)/i.test(trimmed) && options.readFile) {
    const { fromDrawioFile } = await import('@drawsmith/core/drawio');
    const read = await fromDrawioFile(trimmed);
    if (read.status === 'unsupported')
      return { status: 'other-xml', root: read.root };
    if (read.status !== 'ok' || read.file.pages.every(p => !p.doc.nodes.length))
      return { status: 'empty' };
    const warnings = read.warnings.filter(w => w.severity === 'warning');
    if (read.file.pages.length > 1)
      return {
        status: 'file',
        format: 'drawio',
        file: read.file,
        warnings: warnings.map(w =>
          drawioWarning(
            w,
            read.file.pages.find(p => p.id === w.pageId)?.doc ??
              (read.file.pages[0] as DiagramFile['pages'][number]).doc
          )
        ),
        fonts: read.fonts,
      };
    const doc = (read.file.pages[0] as DiagramFile['pages'][number]).doc;
    return {
      status: 'ok',
      format: 'drawio',
      kind: doc.kind ?? 'free',
      doc,
      warnings: warnings.map(w => drawioWarning(w, doc)),
      fonts: read.fonts,
    };
  }
  if (/^(<|%3C)/i.test(trimmed)) {
    const { fromDrawio } = await import('@drawsmith/core/drawio');
    const read = await fromDrawio(trimmed);
    if (read.status === 'unsupported')
      return { status: 'other-xml', root: read.root };
    if (read.status !== 'ok' || read.doc.nodes.length === 0)
      return { status: 'empty' };
    return {
      status: 'ok',
      format: 'drawio',
      kind: read.doc.kind ?? 'free',
      doc: read.doc,
      warnings: read.warnings
        .filter(w => w.severity === 'warning')
        .map(w => drawioWarning(w, read.doc)),
      fonts: read.fonts,
    };
  }
  if (/^[ \t]*@start[a-z]+\b/im.test(text)) {
    const { loadPlantUML } = await import('@drawsmith/core/plantuml/load');
    const read = await loadPlantUML(text);
    if (read.status === 'unsupported')
      return { status: 'unsupported', keyword: read.type, format: 'plantuml' };
    if (read.status !== 'ok') return { status: 'empty' };
    return {
      status: 'ok',
      format: 'plantuml',
      kind: read.type,
      doc: read.doc,
      warnings: read.warnings
        .filter(w => w.severity === 'warning')
        .map(w => textWarning(w, 'plantuml')),
    };
  }
  const { loadMermaid } = await import('@drawsmith/core/mermaid/load');
  const read = await loadMermaid(text);
  if (read.status === 'unsupported')
    return { status: 'unsupported', keyword: read.keyword };
  if (read.status !== 'ok') return { status: 'empty' };
  return {
    status: 'ok',
    format: 'mermaid',
    kind: read.type,
    doc: read.doc,
    warnings: read.warnings
      .filter(w => w.severity === 'warning')
      .map(w => textWarning(w, 'mermaid')),
  };
}

/** A sample whose width differs between most faces. */
const FONT_SAMPLE = 'mmmmmmmmmmlli1WQ@#';

/**
 * Whether this page can draw `family`: a face of it the page loaded, or
 * one the system has, which draws the sample at another width than each
 * generic family does alone. Asks nothing of the network.
 */
export function pageHasFont(family: string): boolean {
  if (typeof document === 'undefined') return true;
  const want = family.replace(/^["']|["']$/g, '').toLowerCase();
  let loaded = false;
  document.fonts.forEach(face => {
    if (
      face.status === 'loaded' &&
      face.family.replace(/^["']|["']$/g, '').toLowerCase() === want
    )
      loaded = true;
  });
  if (loaded) return true;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return true;
  const quoted = `"${want.replace(/"/g, '')}"`;
  return ['monospace', 'serif', 'sans-serif'].some(base => {
    context.font = `40px ${base}`;
    const alone = context.measureText(FONT_SAMPLE).width;
    context.font = `40px ${quoted}, ${base}`;
    return context.measureText(FONT_SAMPLE).width !== alone;
  });
}

/** Files the chooser offers. */
const ACCEPT =
  '.mmd,.mermaid,.puml,.plantuml,.pu,.md,.txt,.json,.drawio,.xml,text/plain,text/markdown,application/json,application/xml,text/xml';

/** Leaves nothing selected when what is selected is all diagrams that
 *  place their own parts (a sequence diagram, a mind map, a board), as
 *  bringing one in selects it: a selected one moves whole under a drag
 *  on any of its parts, so the first drag would move all of it. */
function unselectWholeDiagrams(store: DiagramStore): void {
  const { doc, selection } = store.getState();
  const whole = (id: string) =>
    (doc.groups ?? []).some(
      g =>
        g.id === id &&
        g.layout !== undefined &&
        (g.layout.name !== 'stack' || g.frame === false)
    );
  if (selection.length > 0 && selection.every(whole)) store.clearSelection();
}

/** The body of the dialog, made each time it opens. */
function ImportBody({ onDone }: { onDone(): void }): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const pages = usePages();
  const bring = useImportDoc();
  const view = useViewport();
  const store = useDiagramStore();
  // A read-only editor brings nothing in, so neither choice is offered.
  const { readOnly } = useAbilities();
  const id = React.useId();
  const [text, setText] = React.useState('');
  const [reading, setReading] = React.useState<ReadImportResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState('');
  const [over, setOver] = React.useState(false);

  // Read again as the text changes; an older reading never replaces a
  // newer one.
  React.useEffect(() => {
    let live = true;
    setFailed('');
    if (!text.trim()) {
      setReading(null);
      return;
    }
    readImport(
      text,
      store.getState().kinds,
      pages ? { readFile: pages.readFile } : {}
    ).then(
      r => {
        if (live) setReading(r);
      },
      () => {
        if (live) setReading({ status: 'empty' });
      }
    );
    return () => {
      live = false;
    };
  }, [text, store, pages]);

  const readFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_PASTE_CHARS * 4) {
      setReading({ status: 'too-large' });
      return;
    }
    file.text().then(setText, () => setReading({ status: 'empty' }));
  };

  const found = reading?.status === 'ok' ? reading : null;
  const whole = reading?.status === 'file' ? reading : null;
  const read = found ?? whole;
  // The fonts a file asks for that this page cannot draw, said once; the
  // dialog never loads one.
  const missingFonts = React.useMemo(
    () =>
      (read?.fonts ?? [])
        .map(f => f.family)
        .filter(family => !pageHasFont(family)),
    [read]
  );
  const go = (how: 'replace' | 'beside') => {
    if (!found || busy) return;
    setBusy(true);
    bring[how](found.doc, { format: found.format }).then(
      out => {
        setBusy(false);
        if (out.status === 'error') {
          setFailed(
            words.importFailed(
              out.message === 'refused' ? words.importRefused : out.message
            )
          );
          return;
        }
        onDone();
        if (how === 'replace') view.fit();
        else {
          view.fitSelection();
          unselectWholeDiagrams(store);
        }
      },
      (error: unknown) => {
        setBusy(false);
        setFailed(words.importFailed(String(error)));
      }
    );
  };

  // With pages: a file opens whole or adds its pages, and one diagram
  // goes into a page of its own, as well as in place of or beside what
  // the page shows.
  const pagesGo = (how: 'open' | 'add' | 'page') => {
    if (!pages || busy) return;
    if (how === 'page' && found) pages.addPage(found.doc);
    else if (how === 'open' && whole) pages.openFile(whole.file);
    else if (how === 'add' && whole) pages.addPages(whole.file.pages);
    else return;
    onDone();
  };

  let summary = '';
  let problem = '';
  if (whole) summary = words.importPagesFound(whole.file.pages.length);
  else if (reading?.status === 'ok')
    summary = words.importFound({
      format: reading.format,
      // A kind of the app's own is called by its name in words.
      kind:
        labels.kinds[reading.kind]?.label ?? words.diagramKind(reading.kind),
      nodes: reading.doc.nodes.length,
      edges: reading.doc.edges.length,
    });
  else if (reading?.status === 'unsupported')
    problem =
      reading.format === 'plantuml'
        ? words.importUnsupportedPlantUML(reading.keyword)
        : words.importUnsupported(reading.keyword);
  else if (reading?.status === 'other-xml')
    problem = words.importOtherXml(reading.root);
  else if (reading?.status === 'invalid') problem = words.importInvalid;
  else if (reading?.status === 'too-large') problem = words.importTooLarge;
  else if (reading?.status === 'empty') problem = words.importNothing;

  return (
    <div className='grid min-w-0 gap-4'>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-text`}>{words.importText}</Label>
        {/* A file dropped on the field is read into it; the field and the
            file button are the controls. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: see above */}
        <div
          data-slot='import-drop'
          data-dragging={over ? '' : undefined}
          className='relative'
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={e => {
            const file = e.dataTransfer.files[0];
            setOver(false);
            if (!file) return;
            e.preventDefault();
            readFile(file);
          }}
        >
          <textarea
            id={`${id}-text`}
            data-slot='import-text'
            rows={9}
            dir='auto'
            spellCheck={false}
            value={text}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem || summary ? `${id}-said` : undefined}
            placeholder={'flowchart LR\n  a --> b'}
            onChange={e => setText(e.target.value)}
            className={cn(
              'w-full min-w-0 resize-none rounded-soft border border-rule-strong bg-ground-raised p-2 font-code text-[0.75rem] leading-[1.5] text-ink placeholder:text-ink-soft',
              'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)]',
              'aria-invalid:edge-hand aria-invalid:border-ink'
            )}
          />
          {over ? (
            <div
              aria-hidden='true'
              className='pointer-events-none absolute inset-0 grid place-items-center rounded-soft border border-dashed border-hand bg-hand-wash text-ui text-ink'
            >
              {words.importDrop}
            </div>
          ) : null}
        </div>
      </div>
      <div>
        <label
          className={cn(
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-soft border border-rule-strong bg-ground-raised px-2.5 text-ui font-medium text-ink',
            'hover:text-hand-ink has-[input:focus-visible]:focus-ring'
          )}
        >
          <ImportIcon size={16} />
          {words.importFile}
          <input
            type='file'
            accept={ACCEPT}
            data-slot='import-file'
            className='sr-only'
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              readFile(file);
            }}
          />
        </label>
      </div>
      <div
        id={`${id}-said`}
        role='status'
        data-slot='import-said'
        data-refused={problem ? '' : undefined}
        className='grid gap-1.5'
      >
        {summary ? (
          <p data-slot='import-summary' className='text-ui text-ink'>
            {summary}
          </p>
        ) : null}
        {problem ? <FieldProblem id={`${id}-problem`} text={problem} /> : null}
      </div>
      {missingFonts.length > 0 ? (
        <p data-slot='import-fonts' className='text-meta text-ink-soft'>
          {words.importFontsMissing(missingFonts)}
        </p>
      ) : null}
      {read && read.warnings.length > 0 ? (
        <div className='grid gap-1' data-slot='import-warnings'>
          <h3 className='text-meta font-[650] text-ink'>
            {words.importWarnings}
          </h3>
          <ul className='m-0 grid max-h-32 list-none gap-1 overflow-y-auto p-0'>
            {importWarningLines(read.warnings, words, labels.shape).map(
              (w, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: warnings may repeat and never move
                <li key={i}>
                  <FieldProblem id={`${id}-w-${i}`} text={w} />
                </li>
              )
            )}
          </ul>
        </div>
      ) : null}
      {failed ? <FieldProblem id={`${id}-failed`} text={failed} /> : null}
      <DialogFooter>
        <span
          role='status'
          className='me-auto self-center text-meta text-ink-soft'
        >
          {busy ? words.importBusy : ''}
        </span>
        {pages && whole ? (
          <>
            <Button
              variant='plain'
              data-action='import-open-pages'
              disabled={busy || readOnly}
              onClick={() => pagesGo('open')}
            >
              {words.importOpenPages}
            </Button>
            <Button
              data-action='import-add-pages'
              disabled={busy || readOnly}
              onClick={() => pagesGo('add')}
            >
              {words.importAddPages}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant='plain'
              data-action='import-replace'
              disabled={!found || busy || readOnly}
              onClick={() => go('replace')}
            >
              {pages ? words.importReplacePage : words.importReplace}
            </Button>
            <Button
              variant={pages ? 'plain' : 'primary'}
              data-action='import-beside'
              disabled={!found || busy || readOnly}
              onClick={() => go('beside')}
            >
              {words.importBeside}
            </Button>
            {pages ? (
              <Button
                data-action='import-new-page'
                disabled={!found || busy || readOnly}
                onClick={() => pagesGo('page')}
              >
                {words.importNewPage}
              </Button>
            ) : null}
          </>
        )}
      </DialogFooter>
    </div>
  );
}

/** What `ImportDialog` takes. */
export interface ImportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The import dialog: paste Mermaid, PlantUML, Drawsmith JSON or a draw.io
 * diagram, drop a file on the field, or choose one (a `.drawio` or `.puml`
 * file among them).
 * It says what it found (the kind of diagram, how many nodes and edges,
 * and what the importer changed or left out, in ink), then replaces the diagram or adds the new one beside it, laid out
 * on its own and clear of what is there; each is one undo step.
 */
export function ImportDialog({
  open,
  onOpenChange,
  className,
}: ImportDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const focus = useFocusAfterAction();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='import'
        closeLabel={words.close}
        onCloseAutoFocus={focus.onCloseAutoFocus}
        className={cn('max-w-lg', className)}
      >
        <DialogHeader>
          <DialogTitle>{words.importTitle}</DialogTitle>
          <DialogDescription>{words.importDescription}</DialogDescription>
        </DialogHeader>
        {open ? (
          <ImportBody
            onDone={() => {
              focus.acted();
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
