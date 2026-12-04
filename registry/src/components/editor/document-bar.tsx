'use client';

import { editorGrid } from '@drawsmith/core/edit';
import {
  useAbilities,
  useAction,
  useCommand,
  useCommands,
  useDoc,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { BAR_CALLS, useArrangeRefusal } from '@/components/editor/arrange';
import { BarButton } from '@/components/editor/bar-button';
import { useEditorLabels } from '@/components/editor/labels';
import { CodeIcon } from '@/components/icons/code';
import { ExportIcon } from '@/components/icons/export';
import { GridIcon } from '@/components/icons/grid';
import { ImportIcon } from '@/components/icons/import';
import { RedoIcon } from '@/components/icons/redo';
import { SearchIcon } from '@/components/icons/search';
import { TemplateIcon } from '@/components/icons/template';
import { TidyIcon } from '@/components/icons/tidy';
import { UndoIcon } from '@/components/icons/undo';
import { Kbd } from '@/components/ui/kbd';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/* The bar is folded in the narrow layout (the container query and its
   twin keyed on the frame's `data-narrow`), and wherever its words do not
   fit (`data-folded`, set by the bar itself): the buttons show only their
   icons, and the document's state goes under its name. */
const FOLDED_WORDS =
  '@max-[720px]/editor:sr-only group-data-[narrow]/editor:sr-only group-data-[folded]/bar:sr-only';
const FOLDED_HIDDEN =
  '@max-[720px]/editor:hidden group-data-[narrow]/editor:hidden group-data-[folded]/bar:hidden';
const FOLDED_SHRINK =
  '@max-[720px]/editor:shrink group-data-[narrow]/editor:shrink group-data-[folded]/bar:shrink';
const FOLDED_STACK =
  '@max-[720px]/editor:flex-col @max-[720px]/editor:items-start @max-[720px]/editor:gap-0 group-data-[narrow]/editor:flex-col group-data-[narrow]/editor:items-start group-data-[narrow]/editor:gap-0 group-data-[folded]/bar:flex-col group-data-[folded]/bar:items-start group-data-[folded]/bar:gap-0';

/**
 * Folds the bar while its words do not fit `row`: `data-folded` on the bar
 * (the row's parent) whenever the row would overflow with them shown. It
 * is worked out when the bar is first drawn, when the row's size changes,
 * when what is in the row changes, when the editor's frame takes or leaves
 * its narrow layout (which shows or hides the words with no change to the
 * row itself) and when the page's fonts have loaded, by showing the words
 * and measuring, before the browser paints, so nothing is drawn unfolded
 * and then folded. It cannot feed itself: the
 * row's own size never depends on the fold, and the fold is marked on the
 * bar, outside what is watched.
 */
function useFold(row: React.RefObject<HTMLDivElement | null>): void {
  React.useLayoutEffect(() => {
    const el = row.current;
    const bar = el?.parentElement;
    if (!el || !bar) return;
    // WebKit keeps a button's width when a fold on an ancestor shows or
    // hides its words, so what the buttons and the file block hold is laid
    // out afresh round each change (never the buttons themselves, which
    // may have focus); the inline styles this writes are not changes to
    // watch.
    const relayout = (): void => {
      const parts = el.querySelectorAll<HTMLElement>(
        '[data-slot=bar-button] > *, [data-slot=document-file] > *'
      );
      for (const part of parts) part.style.display = 'none';
      void el.offsetWidth;
      for (const part of parts) part.style.removeProperty('display');
    };
    const fit = (): void => {
      const was = bar.hasAttribute('data-folded');
      if (was) bar.removeAttribute('data-folded');
      relayout();
      const over = el.scrollWidth > el.clientWidth + 1;
      if (over) {
        bar.setAttribute('data-folded', '');
        relayout();
      }
      changed?.takeRecords();
    };
    let live = true;
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    fonts?.addEventListener('loadingdone', fit);
    void fonts?.ready.then(() => {
      if (live) fit();
    });
    const sized =
      typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    sized?.observe(el);
    const changed =
      typeof MutationObserver === 'function' ? new MutationObserver(fit) : null;
    changed?.observe(el, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['class', 'style', 'hidden'],
    });
    const frame = bar.closest('[data-slot=editor-frame]');
    if (frame) changed?.observe(frame, { attributeFilter: ['data-narrow'] });
    fit();
    return () => {
      live = false;
      sized?.disconnect();
      changed?.disconnect();
      fonts?.removeEventListener('loadingdone', fit);
    };
  }, [row]);
}

/** Undo and redo, from the session's own actions: their names, whether
 *  each would do anything, and their keys. */
function HistoryButtons(): React.JSX.Element {
  const undo = useAction('undo');
  const redo = useAction('redo');
  return (
    <>
      <BarButton
        data-action='undo'
        label={undo.label}
        icon={<UndoIcon />}
        shortcut={undo.shortcut}
        enabled={undo.enabled}
        onClick={() => undo.run()}
      />
      <BarButton
        data-action='redo'
        label={redo.label}
        icon={<RedoIcon />}
        shortcut={redo.shortcut}
        enabled={redo.enabled}
        onClick={() => redo.run()}
      />
    </>
  );
}

/** Align, distribute and tidy up, each enabled only when it would move
 *  something. Tidy up straightens the selection when it can, else the
 *  whole diagram. */
function ArrangeButtons(): React.JSX.Element {
  const words = useEditorLabels();
  const values = useCommands(BAR_CALLS);
  const whole = useCommand('tidy');
  const part = useCommand('tidySelection');
  const tidy = part.enabled ? part : whole;
  const why = useArrangeRefusal();
  return (
    <>
      {BAR_CALLS.map((call, i) => {
        const value = values[i];
        const Icon = call.Icon;
        if (!value || !Icon) return null;
        return (
          <BarButton
            key={call.id}
            data-command={call.id}
            label={words[call.word]}
            icon={<Icon />}
            shortcut={value.shortcut}
            enabled={value.enabled}
            onClick={() => value.run()}
          />
        );
      })}
      <BarButton
        data-command='tidy'
        label={tidy.label}
        icon={<TidyIcon />}
        shortcut={tidy.shortcut}
        enabled={tidy.enabled}
        why={why}
        onClick={() => tidy.run()}
      />
    </>
  );
}

/** The grid: on while the document shows one, so moves snap to it. */
function GridToggle(): React.JSX.Element {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const toggle = useCommand('toggleGrid');
  const on = editorGrid(doc).style !== 'none';
  return (
    <BarButton
      data-command='grid'
      label={words.grid}
      icon={<GridIcon />}
      shortcut={toggle.shortcut}
      enabled={toggle.enabled}
      pressed={on}
      onClick={() => toggle.run()}
    />
  );
}

/** What `EditorToolbar` takes. */
export interface EditorToolbarProps
  extends Omit<React.ComponentProps<typeof Toolbar>, 'children'> {
  /** Drawn before the document's name: a logo, or a toggle of the lists
   *  column. */
  start?: React.ReactNode;
  /** The host's logo, before the document's name. */
  logo?: React.ReactNode;
  /** The document's name. */
  fileName?: React.ReactNode;
  /** A few words on the document's state, after its name. */
  fileState?: React.ReactNode;
  /** The switch to the diagram's text: absent, none is shown. */
  textView?: { pressed: boolean; onPressedChange(pressed: boolean): void };
  /** Opens the command palette; absent, its button is not shown. */
  onCommands?: () => void;
  /** The keys that open the command palette, for its button. */
  commandsShortcut?: { label: string; aria: string } | undefined;
  /** Opens the template dialog; absent, its button is not shown. */
  onTemplates?: () => void;
  /** Opens the import; absent, its button is not shown. */
  onImport?: () => void;
  /** The import control in place of the default button. */
  importButton?: React.ReactNode;
  /** Opens the export; absent, its button is not shown. */
  onExport?: () => void;
  /** The export control in place of the default button. */
  exportButton?: React.ReactNode;
  /** The host's one main action, at the bar's end. */
  primaryAction?: React.ReactNode;
  /** Drawn at the very end: a toggle of the panels column. */
  end?: React.ReactNode;
}

/**
 * The document bar: the document's name and state, undo and redo, align,
 * distribute, tidy up and the grid, the switch to the diagram's text, and
 * at the far end the command palette's button, a new diagram from a
 * template, import, export and the
 * host's main action. It is one toolbar: one tab stop, the arrow keys moving between
 * its buttons (mirrored in a right-to-left page), Home and End to its
 * ends.
 */
export function EditorToolbar({
  start,
  logo,
  fileName,
  fileState,
  textView,
  onCommands,
  commandsShortcut,
  onTemplates,
  onImport,
  importButton,
  onExport,
  exportButton,
  primaryAction,
  end,
  className,
  ...props
}: EditorToolbarProps): React.JSX.Element {
  const words = useEditorLabels();
  // A read-only editor brings nothing in.
  const { readOnly } = useAbilities();
  const row = React.useRef<HTMLDivElement>(null);
  useFold(row);
  return (
    <Toolbar
      data-slot='document-bar'
      aria-label={words.documentBar}
      className={cn(
        'group/bar h-[46px] shrink-0 gap-1 overflow-hidden',
        className
      )}
      {...props}
    >
      {start}
      {/* Its words fold away first; what still does not fit scrolls, and
          the toggles at the ends and the host's action stay in sight. */}
      <div
        ref={row}
        className='flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]'
      >
        {logo !== undefined ||
        fileName !== undefined ||
        fileState !== undefined ? (
          <div
            data-slot='document-file'
            className={cn(
              'me-1 flex min-h-7 min-w-0 shrink-0 items-center gap-2 border-e border-rule pe-3',
              FOLDED_SHRINK
            )}
          >
            {logo}
            <span
              className={cn(
                'flex min-w-0 items-baseline gap-2 leading-tight',
                FOLDED_STACK
              )}
            >
              {fileName !== undefined ? (
                <span
                  data-slot='document-name'
                  className='max-w-full truncate font-semibold'
                >
                  {fileName}
                </span>
              ) : null}
              {fileState !== undefined ? (
                <span
                  data-slot='document-state'
                  className='max-w-full truncate text-meta leading-tight text-ink-soft'
                >
                  {fileState}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset groups form fields; these are buttons in a toolbar */}
        <div
          role='group'
          data-slot='document-group'
          data-group='history'
          aria-label={words.groupHistory}
          className='flex gap-1'
        >
          <HistoryButtons />
        </div>
        <ToolbarSeparator />
        {/* biome-ignore lint/a11y/useSemanticElements: as above */}
        <div
          role='group'
          data-slot='document-group'
          data-group='arrange'
          aria-label={words.groupArrange}
          className='flex gap-1'
        >
          <ArrangeButtons />
          <GridToggle />
        </div>
        {textView ? (
          <>
            <ToolbarSeparator />
            <BarButton
              data-toggle='text'
              label={words.textView}
              icon={<CodeIcon />}
              pressed={textView.pressed}
              onClick={() => textView.onPressedChange(!textView.pressed)}
            >
              <span className={FOLDED_WORDS}>{words.textView}</span>
            </BarButton>
          </>
        ) : null}
        <span className='flex-1 shrink-0' />
        {onCommands ? (
          <BarButton
            data-action='commands'
            label={words.commands}
            icon={<SearchIcon />}
            aria-haspopup='dialog'
            aria-keyshortcuts={commandsShortcut?.aria}
            onClick={onCommands}
          >
            <span className={FOLDED_WORDS}>{words.commands}</span>
            {commandsShortcut ? (
              <Kbd className={FOLDED_HIDDEN}>{commandsShortcut.label}</Kbd>
            ) : null}
          </BarButton>
        ) : null}
        {onTemplates ? (
          <BarButton
            data-action='templates'
            label={words.templates}
            icon={<TemplateIcon />}
            aria-haspopup='dialog'
            enabled={!readOnly}
            onClick={onTemplates}
          >
            <span className={FOLDED_WORDS}>{words.templates}</span>
          </BarButton>
        ) : null}
        {importButton ??
          (onImport ? (
            <BarButton
              data-action='import'
              label={words.import}
              icon={<ImportIcon />}
              aria-haspopup='dialog'
              enabled={!readOnly}
              onClick={onImport}
            >
              <span className={FOLDED_WORDS}>{words.import}</span>
            </BarButton>
          ) : null)}
        {exportButton ??
          (onExport ? (
            <BarButton
              data-action='export'
              label={words.export}
              icon={<ExportIcon />}
              aria-haspopup='dialog'
              onClick={onExport}
            >
              <span className={FOLDED_WORDS}>{words.export}</span>
            </BarButton>
          ) : null)}
      </div>
      {primaryAction ? (
        <div data-slot='document-action' className='ms-1 flex shrink-0'>
          {primaryAction}
        </div>
      ) : null}
      {end}
    </Toolbar>
  );
}
