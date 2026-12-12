'use client';

import type { IconSet } from '@drawsmith/core';
import { coerceDoc, type DiagramDoc, type Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { Theme } from '@drawsmith/core/theme';
import {
  type EditorSession,
  useAbilities,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useIcons,
  useImportDoc,
} from '@drawsmith/react/edit';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import * as React from 'react';
import { FieldProblem } from '@/components/editor/fields';
import { useFocusAfterAction } from '@/components/editor/focus-back';
import { useEditorLabels } from '@/components/editor/labels';
import { TemplateIcon } from '@/components/icons/template';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** One starting point the template dialog offers: a document, with the
 *  words the dialog shows for it. */
export interface EditorTemplate {
  /** Unique among the templates given. */
  readonly id: string;
  /** Its name, as the dialog shows it. */
  readonly name: string;
  /** One line of what it is for. */
  readonly description: string;
  /** The document it starts. Positions may be left out: it is laid out
   *  when it is used, as an import is. */
  readonly doc: DiagramDoc;
}

/** Whether a document draws nothing: no node and no group. */
export function isEmptyDoc(doc: DiagramDoc): boolean {
  return doc.nodes.length === 0 && (doc.groups?.length ?? 0) === 0;
}

/** A template's picture: its SVG, and how many warnings drawing it gave. */
interface Picture {
  readonly svg: string;
  readonly warnings: number;
}

/** What a picture is drawn with: the canvas's theme, icons and fonts. */
export interface DrawnWith {
  readonly theme: Theme | undefined;
  readonly icons: IconSet;
  readonly fontSet: EditorSession['fontSet'];
}

/* Pictures already drawn, by document, then by the theme and the icons
   they were drawn with, so the dialog opened again shows them at once. */
const DRAWN = new WeakMap<
  DiagramDoc,
  WeakMap<object, WeakMap<IconSet, Promise<Picture>>>
>();
const NO_THEME = {};

/* One picture is drawn at a time, so a dialog of many templates never
   starts many layouts at once. */
let queue: Promise<unknown> = Promise.resolve();

/** Draws a template's picture with the canvas's colours left to the page,
 *  so it follows the editor's mode, and with no ground of its own. A
 *  template that cannot be drawn gives an empty picture with one warning. */
function pictureOf(
  template: EditorTemplate,
  index: number,
  using: DrawnWith
): Promise<Picture> {
  let byTheme = DRAWN.get(template.doc);
  if (!byTheme) {
    byTheme = new WeakMap();
    DRAWN.set(template.doc, byTheme);
  }
  const theme = using.theme ?? NO_THEME;
  let byIcons = byTheme.get(theme);
  if (!byIcons) {
    byIcons = new WeakMap();
    byTheme.set(theme, byIcons);
  }
  const known = byIcons.get(using.icons);
  if (known) return known;
  const made = queue.then(async (): Promise<Picture> => {
    const [{ drawDiagram }, { renderSvg }] = await Promise.all([
      import('@drawsmith/react'),
      import('@drawsmith/core/svg'),
    ]);
    const drawn = await drawDiagram(
      { doc: template.doc },
      {
        icons: using.icons,
        ...(using.theme ? { theme: using.theme } : {}),
        ...(using.fontSet ? { fontSet: using.fontSet } : {}),
      }
    );
    if (drawn?.status !== 'ok') return { svg: '', warnings: 1 };
    return {
      svg: renderSvg(drawn.scene, {
        colors: 'page',
        background: false,
        idPrefix: `drawsmith-template-${index}`,
        ...(using.theme ? { theme: using.theme } : {}),
      }),
      warnings: drawn.warnings.length,
    };
  });
  queue = made.catch(() => undefined);
  // A picture whose code failed to load is tried again the next time.
  made.catch(() => byIcons.delete(using.icons));
  byIcons.set(using.icons, made);
  return made;
}

/** What the canvas draws a template's picture with: its theme, icons and
 *  fonts. */
export function useDrawnWith(): DrawnWith {
  const session = useEditorSession();
  const { combined } = useIcons();
  return React.useMemo(
    (): DrawnWith => ({
      theme: session?.theme,
      icons: combined,
      fontSet: session?.fontSet,
    }),
    [session, combined]
  );
}

/** A template's picture in a box of fixed size, so what holds it keeps its
 *  shape while pictures arrive: the dialog's grid, and the templates under
 *  "More shapes". It is a picture of what the name says, so it is hidden
 *  from assistive technology. `className` sizes the box, after its own
 *  classes. */
export function TemplatePicture({
  template,
  index,
  using,
  className,
}: {
  template: EditorTemplate;
  /** Its place among the templates given, which keeps the ids of its
   *  picture apart from the others'. */
  index: number;
  using: DrawnWith;
  className?: string;
}): React.JSX.Element {
  const [picture, setPicture] = React.useState<Picture | null>(null);
  React.useEffect(() => {
    let live = true;
    setPicture(null);
    pictureOf(template, index, using).then(
      p => {
        if (live) setPicture(p);
      },
      () => {
        if (live) setPicture({ svg: '', warnings: 1 });
      }
    );
    return () => {
      live = false;
    };
  }, [template, index, using]);
  return (
    <span
      aria-hidden='true'
      data-slot='template-picture'
      data-state={picture ? 'ready' : 'loading'}
      data-warnings={picture?.warnings}
      className={cn(
        'pointer-events-none grid h-[124px] w-full place-items-center overflow-hidden rounded-soft border border-rule bg-ground p-2.5',
        '[&>svg]:h-full [&>svg]:w-full',
        className
      )}
      // The engine's own output, which escapes every word it writes.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
      dangerouslySetInnerHTML={picture ? { __html: picture.svg } : undefined}
    />
  );
}

/** Calls `then` once the canvas shows a picture of `doc`, every node of
 *  it drawn, or after a second and a half if it never does; at once when
 *  there is no canvas. */
function whenDrawn(
  session: EditorSession | null,
  doc: DiagramDoc,
  then: () => void
): void {
  if (!session) {
    then();
    return;
  }
  const ids = new Set(doc.nodes.filter(n => !n.hidden).map(n => n.id));
  const drawn = () => {
    const nodes = session.getGeometry()?.nodes ?? [];
    let found = 0;
    for (const n of nodes) if (ids.has(n.id)) found++;
    return found >= ids.size;
  };
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    stop();
    clearTimeout(timer);
    then();
  };
  const stop = session.subscribe(() => {
    if (drawn()) finish();
  });
  const timer = setTimeout(finish, 1500);
  if (drawn()) finish();
}

/** What `useApplyTemplate` gives: uses a template, resolving to the
 *  words of what went wrong, or to the empty string when it was used. */
export type ApplyTemplate = (
  template: EditorTemplate,
  how: 'replace' | 'beside',
  options?: {
    /** Beside only: the point on the canvas its top left goes to, as a
     *  drop puts it. Absent: beside the diagram, clear of it. */
    readonly at?: Point;
  }
) => Promise<string>;

/**
 * Using a template, as the dialog and the templates under "More shapes"
 * do: in place of the diagram, or beside it with what it added selected,
 * as one undo step named for the template, and then the view brought to
 * the new picture once the canvas draws it (fitted to a replaced diagram,
 * to what was added beside, or, for one dropped where it is wanted, only
 * moved as far as it takes to show it).
 */
export function useApplyTemplate(): ApplyTemplate {
  const words = useEditorLabels();
  const bring = useImportDoc();
  const store = useDiagramStore();
  const session = useEditorSession();
  return React.useCallback<ApplyTemplate>(
    (template, how, options = {}) => {
      // The history names the step for the template, not as the paste that
      // adds its elements.
      const label =
        how === 'replace'
          ? words.templateStartedStep(template.name)
          : words.templateAddedStep(template.name);
      const doc = coerceDoc(template.doc).doc;
      const done =
        how === 'replace'
          ? bring.replace(doc, { step: { label } })
          : bring.beside(doc, {
              step: { label },
              ...(options.at ? { at: options.at } : {}),
            });
      return done.then(
        out => {
          if (out.status === 'error') return words.templateFailed(out.message);
          // The canvas draws the new document a moment later; the view is
          // fitted to that picture, not to the one before it.
          whenDrawn(session, store.getState().doc, () => {
            if (how === 'replace') session?.viewport.fit({ animate: true });
            else if (options.at) session?.reveal(store.getState().selection);
            else session?.fitSelection();
            if (how !== 'replace') unselectWholeDiagrams(store);
          });
          return '';
        },
        (error: unknown) => words.templateFailed(String(error))
      );
    },
    [words, bring, store, session]
  );
}

/** The body of the dialog, made each time it opens, so it reads the
 *  diagram as it is then. */
function TemplateBody({
  templates,
  onDone,
}: {
  templates: readonly EditorTemplate[];
  onDone(): void;
}): React.JSX.Element {
  const words = useEditorLabels();
  const apply = useApplyTemplate();
  const { doc } = useDoc();
  const { readOnly } = useAbilities();
  const id = React.useId();
  const [chosen, setChosen] = React.useState(templates[0]?.id ?? '');
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState('');
  // Read once, as the dialog opens: what the canvas holds then decides
  // what using a template does.
  const [empty] = React.useState(() => isEmptyDoc(doc));
  const using = useDrawnWith();

  const template = templates.find(t => t.id === chosen);

  const go = (
    how: 'replace' | 'beside',
    picked: EditorTemplate | undefined = template
  ) => {
    if (!picked || busy || readOnly) return;
    setBusy(true);
    setFailed('');
    apply(picked, how).then(problem => {
      setBusy(false);
      if (problem) setFailed(problem);
      else onDone();
    });
  };
  // What Enter or a double click on a template does: the dialog's main
  // button for that template.
  const pick = (t: EditorTemplate | undefined) => {
    if (!t) return;
    go(empty ? 'replace' : 'beside', t);
  };

  return (
    <div className='grid min-w-0 gap-4'>
      <RadioGroupPrimitive.Root
        data-slot='template-grid'
        aria-label={words.templatesList}
        value={chosen}
        onValueChange={setChosen}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          // The template the key was pressed on, which the arrow keys
          // have just chosen.
          const on = (e.target as HTMLElement).closest<HTMLElement>(
            '[data-slot=template]'
          )?.dataset.id;
          pick(templates.find(t => t.id === (on ?? chosen)));
        }}
        className={cn(
          '-mx-1 grid max-h-[min(58vh,560px)] grid-cols-[repeat(auto-fill,minmax(176px,1fr))] content-start gap-3 overflow-y-auto p-1'
        )}
      >
        {templates.map((t, index) => (
          <RadioGroupPrimitive.Item
            key={t.id}
            value={t.id}
            data-slot='template'
            data-id={t.id}
            aria-labelledby={`${id}-${index}-name`}
            aria-describedby={`${id}-${index}-about`}
            // The choice follows focus, as a radio's does: Radix checks
            // an item reached by an arrow key only from the second press
            // after focus was moved to the group by code.
            onFocus={() => setChosen(t.id)}
            onDoubleClick={() => pick(t)}
            className={cn(
              'grid cursor-pointer content-start gap-2 rounded-soft border border-rule bg-ground-raised p-2 text-start text-ink',
              'outline-none hover:border-hand focus-visible:focus-ring',
              'data-[state=checked]:border-ink data-[state=checked]:shadow-[0_0_0_1px_var(--lw-ink)]'
            )}
          >
            <TemplatePicture template={t} index={index} using={using} />
            <span className='grid gap-0.5 px-0.5 pb-0.5'>
              <span
                id={`${id}-${index}-name`}
                data-slot='template-name'
                className='text-ui font-semibold leading-[1.3]'
              >
                {t.name}
              </span>
              <span
                id={`${id}-${index}-about`}
                data-slot='template-about'
                className='text-meta leading-[1.4] text-ink-soft'
              >
                {t.description}
              </span>
            </span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      {failed ? <FieldProblem id={`${id}-failed`} text={failed} /> : null}
      <DialogFooter>
        <span
          role='status'
          className='me-auto self-center text-meta text-ink-soft'
        >
          {busy ? words.templateBusy : ''}
        </span>
        {empty ? (
          <Button
            data-action='template-use'
            disabled={!template || busy || readOnly}
            onClick={() => go('replace')}
          >
            {words.templateUse}
          </Button>
        ) : (
          <>
            <Button
              variant='plain'
              data-action='template-replace'
              disabled={!template || busy || readOnly}
              onClick={() => go('replace')}
            >
              {words.templateReplace}
            </Button>
            <Button
              data-action='template-beside'
              disabled={!template || busy || readOnly}
              onClick={() => go('beside')}
            >
              {words.templateBeside}
            </Button>
          </>
        )}
      </DialogFooter>
    </div>
  );
}

/**
 * What an empty canvas offers, in its middle: a few words and a button that
 * opens the template dialog. Only the card takes the pointer, so a double
 * click or a drag on the canvas round it still reaches the canvas. It is
 * drawn while the diagram holds nothing and the editor is not read-only.
 */
export function EmptyCanvas({
  onTemplates,
}: {
  /** Opens the template dialog. */
  onTemplates(): void;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const { readOnly } = useAbilities();
  const id = React.useId();
  if (readOnly || !isEmptyDoc(doc)) return null;
  return (
    <div
      data-slot='empty-canvas'
      className='pointer-events-none absolute inset-0 z-[5] grid place-items-center p-6'
    >
      <section
        aria-labelledby={`${id}-title`}
        className='pointer-events-auto grid max-w-[320px] justify-items-center gap-3 rounded-soft border border-rule bg-ground-raised px-6 py-5 text-center'
      >
        <div className='grid gap-1'>
          <h2 id={`${id}-title`} className='text-ui font-semibold text-ink'>
            {words.emptyTitle}
          </h2>
          <p className='text-meta leading-[1.45] text-ink-soft'>
            {words.emptyHint}
          </p>
        </div>
        <Button
          data-action='empty-templates'
          aria-haspopup='dialog'
          onClick={onTemplates}
        >
          <TemplateIcon size={16} />
          {words.templates}
        </Button>
      </section>
    </div>
  );
}

/** What `TemplateDialog` takes. */
export interface TemplateDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The templates it offers, in order. */
  templates: readonly EditorTemplate[];
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The template dialog: a grid of starting points, each with its name, a
 * line of what it is for and a still picture drawn from its own document.
 * On an empty canvas the template chosen becomes the diagram; on a canvas
 * that holds something it replaces the diagram or is added beside it, laid
 * out on its own and clear of what is there, unless one of the two lays
 * itself out, when it can only replace it and the dialog says why. Each is
 * one undo step. Arrow keys move between templates, mirrored in a
 * right-to-left editor, and Enter or a double click does the main action.
 */
export function TemplateDialog({
  open,
  onOpenChange,
  templates,
  className,
}: TemplateDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const focus = useFocusAfterAction();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='templates'
        closeLabel={words.close}
        onCloseAutoFocus={focus.onCloseAutoFocus}
        onOpenAutoFocus={event => {
          // Focus goes to the chosen template, where the arrow keys move,
          // not to the grid round it.
          const chosen = (
            event.currentTarget as HTMLElement | null
          )?.querySelector<HTMLElement>(
            '[data-slot=template][data-state=checked]'
          );
          if (!chosen) return;
          event.preventDefault();
          chosen.focus();
        }}
        className={cn('max-w-[680px]', className)}
      >
        <DialogHeader>
          <DialogTitle>{words.templatesTitle}</DialogTitle>
          <DialogDescription>{words.templatesDescription}</DialogDescription>
        </DialogHeader>
        {open ? (
          <TemplateBody
            templates={templates}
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
