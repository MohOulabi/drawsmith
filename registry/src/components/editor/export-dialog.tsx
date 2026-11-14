'use client';

import type { DiagramDoc, Geometry, Id } from '@drawsmith/core';
import { collectElements } from '@drawsmith/core/edit';
import type { Scene, Theme } from '@drawsmith/core/svg';
import {
  type EditorSession,
  useDoc,
  useEditorSession,
  useSelection,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { FieldProblem } from '@/components/editor/fields';
import { useFocusBack } from '@/components/editor/focus-back';
import { type EditorLabels, useEditorLabels } from '@/components/editor/labels';
import { CopyIcon } from '@/components/icons/copy';
import { ExportIcon } from '@/components/icons/export';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

/** The canvas as an export sees it: what it draws, and the selection the
 *  export is of (none for the whole diagram). The shape of the session's
 *  own methods, so a format written for the session reads it as is. */
export interface ExportSession {
  /** The picture to export: the canvas's scene with the marks it shows
   *  drawn in, as the theme styles them, so an export made during a run
   *  shows its state (the session's `getMarkedScene`). */
  getScene(): Scene | null;
  getGeometry(): Geometry | null;
  /** The theme the canvas draws with, when it was given one. */
  readonly theme?: Theme | undefined;
  /** The font set the canvas measures and draws with, if any. */
  readonly fontSet?: EditorSession['fontSet'];
  readonly store: {
    getState(): { readonly selection: readonly Id[] };
  };
}

/** What a format's `create` is given. */
export interface ExportContext {
  /** The document, or the part of it the selection takes. */
  readonly doc: DiagramDoc;
  /** The canvas, whose selection is what is exported (empty for the
   *  whole diagram); null without a canvas. */
  readonly session: ExportSession | null;
  /** The colours the canvas draws with. */
  readonly colorMode: 'light' | 'dark';
}

/** What a format makes: text or a file, and what it could not keep. */
export interface ExportResult {
  readonly content: string | Blob;
  readonly warnings?: readonly string[];
}

/** One way to export. A host passes more (PNG, from the export package's
 *  `pngFormat`, has this shape). */
export interface ExportFormat {
  /** Unique among the formats. */
  readonly id: string;
  /** What the choice shows. */
  readonly label: string;
  /** The file name's extension, without the dot: `json`. */
  readonly extension: string;
  /** The file's media type. Absent: `text/plain`. */
  readonly type?: string;
  /** Makes the text or the file. */
  create(
    context: ExportContext
  ): string | Blob | ExportResult | Promise<string | Blob | ExportResult>;
}

/** What to export: the whole diagram, or the selection. */
export type ExportScope = 'diagram' | 'selection';

/** The part of `doc` a copy of `ids` takes: the elements, what their
 *  groups hold, and the edges whose ends both come. */
export function partOf(doc: DiagramDoc, ids: readonly Id[]): DiagramDoc {
  const part = collectElements(doc, ids);
  const kept = new Set<Id>([
    ...part.nodes.map(n => n.id),
    ...part.groups.map(g => g.id),
  ]);
  const { groups: _groups, ...rest } = doc;
  return {
    ...rest,
    nodes: part.nodes.map(n =>
      n.group !== undefined && !kept.has(n.group)
        ? (({ group: _group, ...node }) => node)(n)
        : n
    ),
    edges: part.edges.filter(e => kept.has(e.from) && kept.has(e.to)),
    ...(part.groups.length
      ? {
          groups: part.groups.map(g =>
            g.group !== undefined && !kept.has(g.group)
              ? (({ group: _group, ...group }) => group)(g)
              : g
          ),
        }
      : {}),
  };
}

/** The formats every editor has: Drawsmith JSON, Mermaid (its writer
 *  loaded only when chosen) and SVG of the canvas's picture in the
 *  colours it draws with. */
export function defaultExportFormats(words: EditorLabels): ExportFormat[] {
  return [
    {
      id: 'json',
      label: words.formatJson,
      extension: 'json',
      type: 'application/json',
      create: ({ doc }) => `${JSON.stringify(doc, null, 2)}\n`,
    },
    {
      id: 'mermaid',
      label: words.formatMermaid,
      extension: 'mmd',
      create: async ({ doc }) => {
        const { toMermaid } = await import('@drawsmith/core/mermaid/write');
        const out = toMermaid(doc);
        return {
          content: out.text,
          warnings: out.warnings.map(w => w.message),
        };
      },
    },
    {
      id: 'svg',
      label: words.formatSvg,
      extension: 'svg',
      type: 'image/svg+xml',
      create: async ({ session, colorMode, doc }) => {
        const whole = session?.getScene();
        if (!session || !whole) throw new Error(words.exportNothing);
        const ids = session.store.getState().selection;
        let scene: Scene | null = whole;
        if (ids.length > 0) {
          const { selectionScene } = await import(
            '@drawsmith/core/svg/selection'
          );
          const geometry = session.getGeometry();
          scene = selectionScene(whole, doc, ids, geometry ? { geometry } : {});
        }
        if (!scene) throw new Error(words.exportNothing);
        const { renderSvg } = await import('@drawsmith/core/svg');
        const theme = session.theme;
        return `${renderSvg(scene, { colors: colorMode, ...(theme ? { theme } : {}) })}\n`;
      },
    },
  ];
}

/** Saves `content` as a file named `name`, through a link the browser
 *  follows. */
function download(content: string | Blob, name: string, type: string): void {
  const blob =
    typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Made =
  | { status: 'busy' }
  | { status: 'ready'; content: string | Blob; warnings: readonly string[] }
  | { status: 'failed'; reason: string };

/** A file name made safe to save: no path, no characters a file system
 *  refuses. */
function safeName(name: string): string {
  const clean = name
    .trim()
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
    .replace(/^\.+/, '');
  return clean || 'diagram';
}

/** The body of the dialog, made each time it opens, so it reads the
 *  document and the selection as they were then. */
function ExportBody({
  formats,
  fileName: initialName,
}: {
  formats: readonly ExportFormat[];
  fileName: string;
}): React.JSX.Element {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const session = useEditorSession();
  const { ids } = useSelection();
  const id = React.useId();
  const [chosen, setChosen] = React.useState(formats[0]?.id ?? '');
  const [scope, setScope] = React.useState<ExportScope>(
    ids.length > 0 ? 'selection' : 'diagram'
  );
  const [name, setName] = React.useState(initialName);
  const [said, setSaid] = React.useState('');
  const format = formats.find(f => f.id === chosen) ?? formats[0];
  const box = React.useRef<HTMLDivElement>(null);

  // The document and selection as the dialog opened, so what is shown
  // does not change while it is read.
  const [opened] = React.useState(() => ({ doc, ids }));
  const context = React.useMemo<ExportContext>(() => {
    const selection = scope === 'selection' ? opened.ids : [];
    const view: ExportSession | null = session
      ? {
          getScene: () => session.getMarkedScene(),
          getGeometry: () => session.getGeometry(),
          theme: session.theme,
          fontSet: session.fontSet,
          store: {
            getState: () => ({ ...session.store.getState(), selection }),
          },
        }
      : null;
    return {
      doc: selection.length ? partOf(opened.doc, selection) : opened.doc,
      session: view,
      colorMode: session?.getColorMode() ?? 'light',
    };
  }, [scope, opened, session]);

  const [made, setMade] = React.useState<Made>({ status: 'busy' });
  React.useEffect(() => {
    if (!format) return;
    let live = true;
    setMade({ status: 'busy' });
    Promise.resolve()
      .then(() => format.create(context))
      .then(
        out => {
          if (!live) return;
          const result =
            typeof out === 'string' || out instanceof Blob
              ? { content: out }
              : out;
          setMade({
            status: 'ready',
            content: result.content,
            warnings: result.warnings ?? [],
          });
        },
        (error: unknown) => {
          if (live)
            setMade({
              status: 'failed',
              reason: error instanceof Error ? error.message : String(error),
            });
        }
      );
    return () => {
      live = false;
    };
  }, [format, context]);

  const text =
    made.status === 'ready' && typeof made.content === 'string'
      ? made.content
      : '';

  const copy = () => {
    const clip = (
      navigator as { clipboard?: { writeText(t: string): Promise<void> } }
    ).clipboard;
    if (!clip) {
      setSaid(words.copyFailed);
      return;
    }
    clip.writeText(text).then(
      () => setSaid(words.copied),
      () => setSaid(words.copyFailed)
    );
  };

  const file = `${safeName(name)}.${format?.extension ?? 'txt'}`;
  return (
    <div
      ref={box}
      data-slot='export-body'
      data-busy={made.status === 'busy' ? '' : undefined}
      className='grid min-w-0 gap-4'
    >
      <fieldset data-slot='export-format' className='grid gap-2'>
        <legend className='mb-2 text-meta font-[650] text-ink'>
          {words.exportFormat}
        </legend>
        <RadioGroup
          value={format?.id ?? ''}
          onValueChange={next => {
            setChosen(next);
            setSaid('');
          }}
          className='grid-cols-2 gap-x-4 gap-y-2'
        >
          {formats.map(f => (
            <div key={f.id} className='flex items-center gap-2'>
              <RadioGroupItem
                id={`${id}-f-${f.id}`}
                value={f.id}
                data-format={f.id}
              />
              <Label htmlFor={`${id}-f-${f.id}`} className='text-ui text-ink'>
                {f.label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      {opened.ids.length > 0 ? (
        <fieldset data-slot='export-scope' className='grid gap-2'>
          <legend className='mb-2 text-meta font-[650] text-ink'>
            {words.exportScope}
          </legend>
          <RadioGroup
            value={scope}
            onValueChange={next => setScope(next as ExportScope)}
            className='gap-2'
          >
            {(['selection', 'diagram'] as const).map(s => (
              <div key={s} className='flex items-center gap-2'>
                <RadioGroupItem id={`${id}-s-${s}`} value={s} data-scope={s} />
                <Label htmlFor={`${id}-s-${s}`} className='text-ui text-ink'>
                  {s === 'diagram'
                    ? words.scopeDiagram
                    : words.scopeSelection(opened.ids.length)}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      ) : null}
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-name`}>{words.fileName}</Label>
        <div className='flex items-center gap-1.5' dir='ltr'>
          <Input
            id={`${id}-name`}
            data-slot='export-name'
            dir='auto'
            value={name}
            spellCheck={false}
            onChange={e => setName(e.target.value)}
          />
          <span className='shrink-0 text-ui text-ink-soft'>
            .{format?.extension}
          </span>
        </div>
      </div>
      {made.status === 'failed' ? (
        <FieldProblem
          id={`${id}-failed`}
          text={words.exportFailed(made.reason)}
        />
      ) : made.status === 'ready' && typeof made.content !== 'string' ? (
        <p className='text-meta text-ink-soft'>{words.exportFile}</p>
      ) : (
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-text`}>{words.exportText}</Label>
          <textarea
            id={`${id}-text`}
            data-slot='export-text'
            readOnly
            rows={8}
            dir='ltr'
            spellCheck={false}
            aria-busy={made.status === 'busy'}
            value={text}
            className={cn(
              'w-full min-w-0 resize-none rounded-soft border border-rule-strong bg-ground-sunk p-2 font-mono text-[0.75rem] leading-[1.5] text-ink',
              'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)]'
            )}
          />
        </div>
      )}
      {made.status === 'ready' && made.warnings.length > 0 ? (
        <div className='grid gap-1' data-slot='export-warnings'>
          <h3 className='text-meta font-[650] text-ink'>
            {words.exportWarnings}
          </h3>
          <ul className='m-0 grid list-none gap-1 p-0 text-meta text-ink'>
            {made.warnings.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: warnings may repeat and never move
              <li key={i}>
                <FieldProblem id={`${id}-w-${i}`} text={w} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <DialogFooter>
        <span
          role='status'
          className='me-auto self-center text-meta text-ink-soft'
        >
          {made.status === 'busy' ? words.exportBusy : said}
        </span>
        <Button
          variant='plain'
          data-action='export-copy'
          disabled={!text}
          onClick={copy}
        >
          <CopyIcon />
          {words.copyText}
        </Button>
        <Button
          data-action='export-download'
          disabled={made.status !== 'ready' || !format}
          onClick={() => {
            if (made.status !== 'ready' || !format) return;
            download(made.content, file, format.type ?? 'text/plain');
          }}
        >
          <ExportIcon />
          {words.download}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** What `ExportDialog` takes. */
export interface ExportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The formats: a list in place of the defaults, or a function from
   *  the defaults to the list. PNG comes this way, from the host. */
  formats?:
    | readonly ExportFormat[]
    | ((defaults: readonly ExportFormat[]) => readonly ExportFormat[]);
  /** The file name without its extension. Default `diagram`. */
  fileName?: string;
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The export dialog: choose a format (Drawsmith JSON, Mermaid, SVG in the
 * colours the canvas draws with, and whatever a host adds), the whole
 * diagram or the selection, and the file's name; see what will be saved,
 * and what the format cannot keep; then download it or copy its text.
 * Mermaid's writer is loaded only when Mermaid is chosen.
 */
export function ExportDialog({
  open,
  onOpenChange,
  formats: given,
  fileName = 'diagram',
  className,
}: ExportDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const formats = React.useMemo(() => {
    const defaults = defaultExportFormats(words);
    if (given === undefined) return defaults;
    return typeof given === 'function' ? given(defaults) : given;
  }, [words, given]);
  const focusBack = useFocusBack();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='export'
        closeLabel={words.close}
        onCloseAutoFocus={focusBack}
        className={cn('max-w-lg', className)}
      >
        <DialogHeader>
          <DialogTitle>{words.exportTitle}</DialogTitle>
          <DialogDescription>{words.exportDescription}</DialogDescription>
        </DialogHeader>
        {open ? <ExportBody formats={formats} fileName={fileName} /> : null}
      </DialogContent>
    </Dialog>
  );
}
