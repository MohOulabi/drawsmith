/* Exporting the document: as Drawsmith JSON, as Mermaid text (the writer
   is loaded only when asked for), and as a self-contained SVG file of the
   picture the canvas shows, in the theme in force; each to download or to
   copy. The list of formats is open: a host adds its own. */

import type { DiagramDoc } from '@drawsmith/core';
import {
  type EditorSession,
  useDoc,
  useEditorSession,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DialogFrame, type DialogState, HIDDEN } from './dialog';
import { UiIcon } from './icons';
import { type UiLabels, useUiLabels } from './labels';
import { classOf, type PartClassName } from './parts';

/** What a format's `create` is given. */
export interface ExportContext {
  /** The document as it is now. */
  readonly doc: DiagramDoc;
  /** The canvas's session, for what it draws; null without a canvas. */
  readonly session: EditorSession | null;
  /** The colours the canvas draws with. */
  readonly colorMode: 'light' | 'dark';
}

/** What a format makes: text or a file, with anything worth saying about
 *  what it could not keep. */
export interface ExportResult {
  readonly content: string | Blob;
  readonly warnings?: readonly string[];
}

/** One way to export. */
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

/** The colours in force on `element`: the nearest `data-theme`, `dark`
 *  or `light` class, else light, as `theme.css` reads them. */
export function colorModeOf(element: Element | null): 'light' | 'dark' {
  const near = element?.closest('[data-theme], .dark, .light');
  const named = near?.getAttribute('data-theme');
  if (named === 'dark' || named === 'light') return named;
  if (near && named === null)
    return near.classList.contains('dark') ? 'dark' : 'light';
  return 'light';
}

/** The kit's formats: Drawsmith JSON, Mermaid and SVG. */
export function defaultExportFormats(words: UiLabels): ExportFormat[] {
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
      create: async ({ session, colorMode }) => {
        const scene = session?.getScene();
        if (!scene) throw new Error(words.exportNothing);
        const { renderSvg } = await import('@drawsmith/core/svg');
        const theme = session?.theme;
        return `${renderSvg(scene, { colors: colorMode, ...(theme ? { theme } : {}) })}\n`;
      },
    },
  ];
}

/** Saves `content` as a file named `name`, as a link the browser follows. */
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

/** The format chosen, made from the document as the dialog opened. */
function useMade(
  format: ExportFormat | undefined,
  context: ExportContext | null
): Made {
  const [made, setMade] = useState<Made>({ status: 'busy' });
  useEffect(() => {
    if (!format || !context) return;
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
  return made;
}

/** Props of `ExportDialog`. */
export interface ExportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The formats: a list in place of the defaults, or a function from the
   *  defaults to the list. PNG and PDF come this way. */
  formats?:
    | readonly ExportFormat[]
    | ((defaults: readonly ExportFormat[]) => readonly ExportFormat[]);
  /** The file name without its extension. Default `diagram`. */
  fileName?: string;
  className?: PartClassName<DialogState>;
  style?: CSSProperties;
}

function ExportBody(props: {
  formats: readonly ExportFormat[];
  fileName: string;
}): ReactElement {
  const words = useUiLabels();
  const { doc } = useDoc();
  const session = useEditorSession();
  const id = useId();
  const [chosen, setChosen] = useState(props.formats[0]?.id ?? '');
  const [said, setSaid] = useState('');
  const format = props.formats.find(f => f.id === chosen) ?? props.formats[0];
  const body = useRef<HTMLDivElement>(null);
  // The document as the dialog opened, so the text does not change while
  // it is read, and the colours the canvas draws with; without a canvas,
  // those where the dialog is.
  const [context, setContext] = useState<ExportContext | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, when the dialog opens.
  useLayoutEffect(() => {
    setContext({
      doc,
      session,
      colorMode: session?.getColorMode() ?? colorModeOf(body.current),
    });
  }, []);
  const made = useMade(format, context);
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

  return (
    <div ref={body} className='drawsmith-ui-dialog-body'>
      <fieldset className='drawsmith-ui-choices'>
        <legend>{words.exportFormat}</legend>
        {props.formats.map(f => (
          <label key={f.id} className='drawsmith-ui-choice'>
            <input
              type='radio'
              name={`${id}-format`}
              value={f.id}
              checked={f.id === format?.id}
              onChange={() => {
                setChosen(f.id);
                setSaid('');
              }}
            />
            {f.label}
          </label>
        ))}
      </fieldset>
      {made.status === 'failed' ? (
        <p className='drawsmith-ui-dialog-error' role='alert'>
          {words.exportFailed(made.reason)}
        </p>
      ) : (
        <textarea
          className='drawsmith-ui-dialog-text'
          aria-label={words.exportText}
          aria-busy={made.status === 'busy'}
          readOnly
          rows={10}
          dir='ltr'
          spellCheck={false}
          value={text}
        />
      )}
      {made.status === 'ready' && made.warnings.length > 0 ? (
        <div className='drawsmith-ui-dialog-notes'>
          <h3>{words.exportWarnings}</h3>
          <ul>
            {made.warnings.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: warnings may repeat and never move
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className='drawsmith-ui-dialog-actions'>
        <button
          type='button'
          className='drawsmith-ui-button drawsmith-ui-dialog-primary'
          disabled={made.status !== 'ready' || !format}
          onClick={() => {
            if (made.status !== 'ready' || !format) return;
            download(
              made.content,
              `${props.fileName}.${format.extension}`,
              format.type ?? 'text/plain'
            );
          }}
        >
          <UiIcon name='download' />
          {words.download}
        </button>
        <button
          type='button'
          className='drawsmith-ui-button'
          disabled={!text}
          onClick={copy}
        >
          <UiIcon name='copy' />
          {words.copy}
        </button>
      </div>
      <div role='status' style={HIDDEN}>
        {said}
      </div>
      {said ? (
        <p className='drawsmith-ui-dialog-said' aria-hidden='true'>
          {said}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Exports the document under the same `EditorRoot`: choose a format, see the
 * text, then download it or copy it. Mermaid's writer is loaded only when
 * Mermaid is chosen, and what Mermaid cannot say is listed plainly. The
 * SVG is the picture the canvas shows, with the colours of the theme in
 * force written into it.
 */
export function ExportDialog(props: ExportDialogProps): ReactElement {
  const words = useUiLabels();
  const formats = useMemo(() => {
    const defaults = defaultExportFormats(words);
    const given = props.formats;
    if (given === undefined) return defaults;
    return typeof given === 'function' ? given(defaults) : given;
  }, [words, props.formats]);
  return (
    <DialogFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={words.exportTitle}
      base='drawsmith-ui-export'
      className={props.className}
      style={props.style}
    >
      <ExportBody formats={formats} fileName={props.fileName ?? 'diagram'} />
    </DialogFrame>
  );
}

/** Props of `ExportButton`. */
export interface ExportButtonProps
  extends Omit<ExportDialogProps, 'open' | 'onOpenChange'> {
  /** Replaces what the button shows. */
  children?: ReactNode;
  buttonClassName?: PartClassName<{ open: boolean }>;
}

/** A button that opens the export dialog. */
export function ExportButton(props: ExportButtonProps): ReactElement {
  const words = useUiLabels();
  const [open, setOpen] = useState(false);
  const { children, buttonClassName, ...dialog } = props;
  return (
    <>
      <button
        type='button'
        className={classOf('drawsmith-ui-button', buttonClassName, { open })}
        aria-haspopup='dialog'
        onClick={() => setOpen(true)}
      >
        {children ?? (
          <>
            <UiIcon name='download' />
            {words.export}
          </>
        )}
      </button>
      <ExportDialog {...dialog} open={open} onOpenChange={setOpen} />
    </>
  );
}
