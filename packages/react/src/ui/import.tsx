/* Importing a diagram: paste text or choose a file, Mermaid or Drawsmith
   JSON. The dialog says what it found (the type, how many nodes and edges,
   and what the importer changed or left out; a Mermaid type that cannot be
   drawn is named as the importer names it), then offers to replace the
   diagram or to add the new one beside it, laid out on its own and placed
   clear of what is there, as one undo step. Bad input never throws. The
   Mermaid importer is loaded only when Mermaid is read. */

import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import {
  MAX_PASTE_CHARS,
  useImportDoc,
  useViewport,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react';
import { DialogFrame, type DialogState, HIDDEN } from './dialog';
import { UiIcon } from './icons';
import { useUiLabels } from './labels';
import { classOf, type PartClassName } from './parts';

/** What a text was read as. */
export type ReadImportResult =
  | {
      readonly status: 'ok';
      /** How it was written. */
      readonly format: 'mermaid' | 'json';
      /** The diagram's type: the Mermaid type read, or the document's
       *  `kind` (`free` when it has none). */
      readonly kind: string;
      readonly doc: DiagramDoc;
      /** What the importer changed or left out, in its own words. */
      readonly warnings: readonly string[];
    }
  /** Mermaid of a type that cannot be drawn; `keyword` as written. */
  | { readonly status: 'unsupported'; readonly keyword: string }
  /** No diagram in it. */
  | { readonly status: 'empty' }
  /** It starts as JSON does but is not JSON. */
  | { readonly status: 'invalid' }
  /** Longer than a paste may be. */
  | { readonly status: 'too-large' };

/**
 * Reads text as Drawsmith JSON (when it starts with `{`) or as Mermaid,
 * found inside prose or a fence as a chat reply holds it. Never throws.
 */
export async function readImport(text: string): Promise<ReadImportResult> {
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
    const { doc, notes } = coerceDoc(value);
    if (doc.nodes.length + (doc.groups?.length ?? 0) === 0)
      return { status: 'empty' };
    return {
      status: 'ok',
      format: 'json',
      kind: doc.kind ?? 'free',
      doc,
      warnings: notes.map(n => n.message),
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
      .map(w => `${w.line}:${w.column} ${w.message}`),
  };
}

/** Files the chooser offers. */
const ACCEPT =
  '.mmd,.mermaid,.md,.txt,.json,text/plain,text/markdown,application/json';

/** Props of `ImportDialog`. */
export interface ImportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  className?: PartClassName<DialogState>;
  style?: CSSProperties;
}

function ImportBody(props: { onDone(): void }): ReactElement {
  const words = useUiLabels();
  const bring = useImportDoc();
  const view = useViewport();
  const id = useId();
  const [text, setText] = useState('');
  const [reading, setReading] = useState<ReadImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  // Read again as the text changes; an older reading never replaces a
  // newer one.
  useEffect(() => {
    let live = true;
    setFailed('');
    if (!text.trim()) {
      setReading(null);
      return;
    }
    readImport(text).then(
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
  }, [text]);

  const found = reading?.status === 'ok' ? reading : null;
  const go = (how: 'replace' | 'beside') => {
    if (!found || busy) return;
    setBusy(true);
    bring[how](found.doc).then(
      out => {
        setBusy(false);
        if (out.status === 'error') {
          setFailed(words.importFailed(out.message));
          return;
        }
        props.onDone();
        if (how === 'replace') view.fit();
        else view.fitSelection();
      },
      (error: unknown) => {
        setBusy(false);
        setFailed(words.importFailed(String(error)));
      }
    );
  };

  let summary = '';
  if (reading?.status === 'ok')
    summary = words.importFound({
      format: reading.format,
      kind: words.diagramKind(reading.kind),
      nodes: reading.doc.nodes.length,
      edges: reading.doc.edges.length,
    });
  else if (reading?.status === 'unsupported')
    summary = words.importUnsupported(reading.keyword);
  else if (reading?.status === 'invalid') summary = words.importInvalid;
  else if (reading?.status === 'too-large') summary = words.importTooLarge;
  else if (reading?.status === 'empty') summary = words.importNothing;

  return (
    <div className='drawsmith-ui-dialog-body'>
      <label className='drawsmith-ui-dialog-label' htmlFor={`${id}-text`}>
        {words.importText}
      </label>
      <textarea
        id={`${id}-text`}
        className='drawsmith-ui-dialog-text'
        rows={10}
        dir='auto'
        spellCheck={false}
        placeholder={words.importPlaceholder}
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <label className='drawsmith-ui-file'>
        <span className='drawsmith-ui-button'>
          <UiIcon name='upload' />
          {words.importFile}
        </span>
        <input
          type='file'
          accept={ACCEPT}
          className='drawsmith-ui-file-input'
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > MAX_PASTE_CHARS * 4) {
              setReading({ status: 'too-large' });
              return;
            }
            file.text().then(setText, () => setReading({ status: 'empty' }));
          }}
        />
      </label>
      <p className='drawsmith-ui-dialog-summary' role='status'>
        {summary}
      </p>
      {found && found.warnings.length > 0 ? (
        <div className='drawsmith-ui-dialog-notes'>
          <h3>{words.importWarnings}</h3>
          <ul>
            {found.warnings.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: warnings may repeat and never move
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {failed ? (
        <p className='drawsmith-ui-dialog-error' role='alert'>
          {failed}
        </p>
      ) : null}
      <div className='drawsmith-ui-dialog-actions'>
        <button
          type='button'
          className='drawsmith-ui-button'
          disabled={!found || busy}
          onClick={() => go('replace')}
        >
          {words.importReplace}
        </button>
        <button
          type='button'
          className='drawsmith-ui-button drawsmith-ui-dialog-primary'
          disabled={!found || busy}
          onClick={() => go('beside')}
        >
          {words.importBeside}
        </button>
      </div>
      <div role='status' style={HIDDEN}>
        {busy ? words.importBusy : ''}
      </div>
    </div>
  );
}

/**
 * Imports a diagram into the canvas under the same `EditorRoot`: paste Mermaid
 * or Drawsmith JSON, or choose a file. It says what it found, then
 * replaces the diagram or adds the new one beside it, each one undo step.
 */
export function ImportDialog(props: ImportDialogProps): ReactElement {
  const words = useUiLabels();
  return (
    <DialogFrame
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={words.importTitle}
      base='drawsmith-ui-import'
      className={props.className}
      style={props.style}
    >
      <ImportBody onDone={() => props.onOpenChange(false)} />
    </DialogFrame>
  );
}

/** Props of `ImportButton`. */
export interface ImportButtonProps
  extends Omit<ImportDialogProps, 'open' | 'onOpenChange'> {
  /** Replaces what the button shows. */
  children?: ReactNode;
  buttonClassName?: PartClassName<{ open: boolean }>;
}

/** A button that opens the import dialog. */
export function ImportButton(props: ImportButtonProps): ReactElement {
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
            <UiIcon name='upload' />
            {words.import}
          </>
        )}
      </button>
      <ImportDialog {...dialog} open={open} onOpenChange={setOpen} />
    </>
  );
}
