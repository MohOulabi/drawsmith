'use client';

import type { DiagramDoc, ShapeDefinition } from '@drawsmith/core';
import type {
  MermaidWriteType,
  MermaidWriteWarning,
} from '@drawsmith/core/mermaid/write';
import {
  DEFAULT_EXPORT_CHOICES,
  EXPORT_SCALES,
  type ExportChoiceOption,
  type ExportChoices,
  type Exporter,
  type ExportInputRow,
  type ExportInputValue,
  type ExportMade,
  type ExportOption,
  type ExportScope,
  pictureSize,
  useExport,
  useLabels,
  useSelection,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { FieldProblem } from '@/components/editor/fields';
import { useFocusBack } from '@/components/editor/focus-back';
import {
  type EditorLabels,
  type ExportNote,
  useEditorLabels,
} from '@/components/editor/labels';
import { usePages } from '@/components/editor/pages';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/* What an exporter is and what it is given are the editing package's, as
   `useExport` reads them; they are named here too, so a host that copies
   this dialog finds them beside it. */
export type {
  ExportChoiceInput,
  ExportChoiceOption,
  ExportChoices,
  ExportColors,
  ExportContext,
  Exporter,
  ExportGrade,
  ExportInput,
  ExportInputValue,
  ExportOption,
  ExportPages,
  ExportResult,
  ExportScope,
  ExportSession,
} from '@drawsmith/react/edit';
export {
  DEFAULT_EXPORT_CHOICES,
  EXPORT_SCALES,
  kindExporters,
  pictureSize,
} from '@drawsmith/react/edit';

/** The most built-ins, and the most shapes, the line of what is drawn
 *  as plain shapes names before it gives only the counts. */
const MOST_STAND_INS = 3;
const MOST_SHAPE_NAMES = 6;

/** A writer's warning in the dictionary's words when it has an entry
 *  for the code, else in the writer's own. */
export function exportNoteLine(
  w: {
    code: string;
    message: string;
    id?: string;
    given?: string;
    drawnAs?: string;
  },
  format: ExportNote['format'],
  words: Pick<EditorLabels, 'exportWarningCodes'>,
  shapeName: (name: string) => string = name => name
): string {
  const say = words.exportWarningCodes[w.code];
  if (!say) return w.message;
  return `${say({
    format,
    code: w.code,
    ...(w.id === undefined ? {} : { id: w.id }),
    ...(w.given === undefined ? {} : { given: shapeName(w.given) }),
    ...(w.drawnAs === undefined ? {} : { drawnAs: shapeName(w.drawnAs) }),
  })}.`;
}

/** What Mermaid's writer said, in the dialog's words: the `stand-in`
 *  warnings, one per host shape, gathered into at most one line for each
 *  kind of loss over every shape together (the nodes drawn as built-in
 *  shapes, naming which become which while there are few enough; the
 *  nodes whose settings, connection points and shape names are lost),
 *  each only when something is lost; then every other warning as the
 *  writer says it. */
export function mermaidLosses(
  warnings: readonly MermaidWriteWarning[],
  words: EditorLabels,
  shapeName: (name: string) => string
): string[] {
  const losses = warnings.flatMap(w => (w.hostShape ? [w.hostShape] : []));
  const others = warnings
    .filter(w => !w.hostShape)
    .map(w => exportNoteLine(w, 'mermaid', words, shapeName));
  if (!losses.length) return others;
  const sum = (f: (l: (typeof losses)[number]) => number): number =>
    losses.reduce((n, l) => n + f(l), 0);
  const groups = new Map<string, string[]>();
  for (const l of losses) {
    const list = groups.get(l.standIn) ?? [];
    list.push(shapeName(l.shape));
    groups.set(l.standIn, list);
  }
  const named =
    groups.size <= MOST_STAND_INS && losses.length <= MOST_SHAPE_NAMES;
  const out = [
    words.exportLostShape({
      count: sum(l => l.nodes.length),
      shapes: losses.length,
      groups: named
        ? [...groups].map(([standIn, shapes]) => ({
            standIn: shapeName(standIn),
            shapes,
          }))
        : null,
    }),
  ];
  const settings = sum(l => l.settings.length);
  if (settings) out.push(words.exportLostSettings(settings));
  const ports = sum(l => l.ports.length);
  if (ports) out.push(words.exportLostPorts(ports));
  const unnamed = sum(l => (l.named ? 0 : l.nodes.length));
  if (unnamed) out.push(words.exportLostName(unnamed));
  return [...out, ...others];
}

/** The Mermaid types an export can be written as, in the order the row
 *  lists them: the writer's own list, named here because the writer is
 *  loaded only when Mermaid is chosen. */
export const EXPORT_MERMAID_TYPES: readonly MermaidWriteType[] = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'architecture',
  'requirement',
  'timeline',
  'c4',
  'journey',
  'kanban',
];

/** One Mermaid type a document can be written as, and what of it that
 *  type leaves out beyond what every type leaves out. */
export interface MermaidTypeOffer {
  readonly type: MermaidWriteType;
  /** Elements it leaves out that another type keeps. */
  readonly elements: number;
  /** Kinds of field it leaves out that another type keeps. */
  readonly fields: number;
}

/** The last document weighed, by its host shapes, so the choices and the
 *  first choice of one export weigh it once. */
const weighed = new WeakMap<
  DiagramDoc,
  {
    shapes: readonly ShapeDefinition[] | undefined;
    offers: Promise<{ types: MermaidTypeOffer[]; best: MermaidWriteType }>;
  }
>();

/**
 * The Mermaid types `doc` can be written as, each with what it leaves out,
 * from the writer's own answer (`toMermaid`'s `leftOut`), and the best of
 * them. What every type leaves out (places and sizes, which no Mermaid
 * text holds) is said in the warnings and not counted against any. A type
 * whose write fails, or which would hold none of the document's elements,
 * is not offered. The best leaves out fewest elements, then fewest fields,
 * then is the type the writer chooses unasked, then comes first in
 * `EXPORT_MERMAID_TYPES`.
 */
export function mermaidTypeOffers(
  doc: DiagramDoc,
  shapes?: readonly ShapeDefinition[]
): Promise<{ types: MermaidTypeOffer[]; best: MermaidWriteType }> {
  const kept = weighed.get(doc);
  if (kept && kept.shapes === shapes) return kept.offers;
  const offers = weigh(doc, shapes);
  weighed.set(doc, { shapes, offers });
  return offers;
}

async function weigh(
  doc: DiagramDoc,
  shapes: readonly ShapeDefinition[] | undefined
): Promise<{ types: MermaidTypeOffer[]; best: MermaidWriteType }> {
  const { toMermaid } = await import('@drawsmith/core/mermaid/write');
  const options = shapes ? { shapes } : {};
  // The type written unasked is weighed as it is written unasked, which
  // may be one region of the canvas alone.
  const own = toMermaid(doc, options);
  const count = doc.nodes.length + doc.edges.length + (doc.groups ?? []).length;
  const writes = EXPORT_MERMAID_TYPES.map(type => ({
    type,
    out: type === own.type ? own : toMermaid(doc, { ...options, type }),
  })).filter(
    ({ out }) =>
      !out.warnings.some(w => w.code === 'internal-error') &&
      !(count > 0 && new Set(out.leftOut.elements).size >= count)
  );
  // What every type leaves out counts against none.
  const everywhere = (
    pick: (l: {
      elements: readonly string[];
      fields: readonly string[];
    }) => readonly string[]
  ) => {
    const [first, ...rest] = writes.map(w => new Set(pick(w.out.leftOut)));
    return new Set(
      [...(first ?? [])].filter(x => rest.every(set => set.has(x)))
    );
  };
  const commonElements = everywhere(l => l.elements);
  const commonFields = everywhere(l => l.fields);
  const types = writes.map(({ type, out }) => ({
    type,
    elements: new Set(
      out.leftOut.elements.filter(id => !commonElements.has(id))
    ).size,
    fields: out.leftOut.fields.filter(f => !commonFields.has(f)).length,
  }));
  const order = (t: MermaidTypeOffer): number[] => [
    t.elements,
    t.fields,
    t.type === own.type ? 0 : 1,
    EXPORT_MERMAID_TYPES.indexOf(t.type),
  ];
  const best =
    [...types].sort((a, b) => {
      const x = order(a);
      const y = order(b);
      const i = x.findIndex((v, k) => v !== y[k]);
      return i < 0 ? 0 : (x[i] as number) - (y[i] as number);
    })[0]?.type ?? own.type;
  return { types, best };
}

/** The exporters every editor has: Drawsmith JSON, Mermaid (its writer
 *  loaded only when chosen, each host shape written as its stand-in, the
 *  type an input of its own that offers each type the writer can write
 *  the document as, saying what each leaves out, and starts at the one
 *  that leaves out least), draw.io (its writer loaded only when chosen, laid out as the
 *  canvas is, each host shape written as its stand-in) and SVG of the
 *  dialog's picture, in the colours, with the ground and the
 *  live states chosen. `shapeName` gives a shape's name in the editor's
 *  words for what Mermaid loses; absent, the name as written. */
export function defaultExporters(
  words: EditorLabels,
  shapeName: (name: string) => string = name => name
): Exporter[] {
  return [
    {
      id: 'json',
      label: words.formatJson,
      extension: 'json',
      type: 'application/json',
      grade: 'whole',
      pages: 'every',
      create: ({ doc, file }) => `${JSON.stringify(file ?? doc, null, 2)}\n`,
    },
    {
      id: 'mermaid',
      label: words.formatMermaid,
      extension: 'mmd',
      grade: 'nearest',
      inputs: [
        {
          type: 'choice',
          id: 'type',
          label: words.mermaidType,
          // Each type the writer can write this as, with what it leaves
          // out, starting at the one that leaves out least.
          choices: async ({ doc, shapes }) =>
            (await mermaidTypeOffers(doc, shapes)).types.map(t => ({
              value: t.type,
              label: words.mermaidTypes[t.type],
              note:
                t.elements + t.fields === 0
                  ? words.mermaidTypeWhole
                  : words.mermaidTypeLeaves(t.elements, t.fields),
            })),
          initial: async ({ doc, shapes }) =>
            (await mermaidTypeOffers(doc, shapes)).best,
        },
      ],
      create: async ({ doc, shapes, inputs }) => {
        const { toMermaid } = await import('@drawsmith/core/mermaid/write');
        const options = shapes ? { shapes } : {};
        // The type the writer chooses is written as it writes it unasked,
        // with what it says of its choice; another is asked for by name.
        const chosen = toMermaid(doc, options);
        const type = EXPORT_MERMAID_TYPES.find(t => t === inputs.type);
        const out =
          type === undefined || type === chosen.type
            ? chosen
            : toMermaid(doc, { ...options, type });
        return {
          content: out.text,
          warnings: mermaidLosses(out.warnings, words, shapeName),
        };
      },
    },
    {
      id: 'drawio',
      label: words.formatDrawio,
      extension: 'drawio',
      type: 'application/vnd.jgraph.mxfile',
      grade: 'nearest',
      pages: 'every',
      // Laid out as the canvas lays it out, with the canvas's theme and
      // fonts, each host shape written as its stand-in.
      create: async ({ doc, file, shapes, session }) => {
        const { toDrawio } = await import('@drawsmith/core/drawio/write');
        const out = await toDrawio(file ?? doc, {
          ...(shapes ? { shapes } : {}),
          ...(session?.theme ? { theme: session.theme } : {}),
          ...(session?.fontSet ? { fontSet: session.fontSet } : {}),
        });
        return {
          content: out.text,
          warnings: out.warnings.map(w =>
            exportNoteLine(w, 'drawio', words, shapeName)
          ),
        };
      },
    },
    {
      id: 'svg',
      label: words.formatSvg,
      extension: 'svg',
      type: 'image/svg+xml',
      grade: 'whole',
      options: ['background', 'colors', 'marks'],
      create: async ({ session, scene, colorMode, background }) => {
        if (!scene) throw new Error(words.exportNothing);
        const { renderSvg } = await import('@drawsmith/core/svg');
        const theme = session?.theme;
        return `${renderSvg(scene, {
          colors: colorMode,
          background,
          ...(theme ? { theme } : {}),
        })}\n`;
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

/** What the export dialog remembers between one opening and the next: the
 *  exporter last chosen, the picture's choices, and what was chosen for
 *  each exporter's own inputs, by exporter id. Never written into the
 *  document. */
export interface ExportSettings {
  /** The id of the exporter last chosen. Absent: the first. */
  readonly exporter?: string;
  readonly choices: ExportChoices;
  readonly inputs: Readonly<
    Record<string, Readonly<Record<string, ExportInputValue>>>
  >;
}

/** Where the settings start: the first exporter, the default choices and
 *  no input chosen. */
export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  choices: DEFAULT_EXPORT_CHOICES,
  inputs: {},
};

/** No inputs chosen: one object, so an exporter with none never looks
 *  changed. */
const NO_INPUTS: Readonly<Record<string, ExportInputValue>> = {};

/** The most choices drawn side by side; more are a list. */
const MOST_CHOICES_ACROSS = 4;

type Made =
  | { status: 'busy' }
  | { status: 'ready'; made: ExportMade }
  | {
      status: 'too-large';
      box: { x: number; y: number; w: number; h: number };
      fits: number | null;
    }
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

/** A choice's words, with its note beside them when it has one. */
function ChoiceWords({
  choice,
}: {
  choice: ExportChoiceOption;
}): React.JSX.Element {
  return (
    <>
      {choice.label}
      {choice.note ? (
        <span data-slot='export-choice-note' className='ms-2 text-ink-soft'>
          {choice.note}
        </span>
      ) : null}
    </>
  );
}

/** A row of choices: its name, then the choices across. */
function ChoiceRow<T extends string>({
  option,
  name,
  value,
  choices,
  onChange,
  describedBy,
  says = 'data-choice',
  slot = 'option',
}: {
  option: string;
  name: string;
  value: T;
  choices: readonly { value: T; label: string; note?: string }[];
  onChange(next: T): void;
  describedBy?: string;
  /** The attribute each choice carries its value in. */
  says?: string;
  /** Whether the row is one of the dialog's own options or an input of
   *  the exporter's, which says how it is named in the page. */
  slot?: 'option' | 'input';
}): React.JSX.Element {
  const id = React.useId();
  // An exporter's input is named as one, in place of the option's names.
  const named: Record<string, string | undefined> =
    slot === 'input'
      ? {
          'data-slot': 'export-input',
          'data-option': undefined,
          'data-input': option,
        }
      : {};
  return (
    <div
      data-slot='export-option'
      data-option={option}
      {...named}
      className='grid gap-x-3 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center'
    >
      <span id={`${id}-name`} className='text-meta font-[650] text-ink'>
        {name}
      </span>
      <RadioGroup
        value={value}
        onValueChange={next => onChange(next as T)}
        aria-labelledby={`${id}-name`}
        {...(describedBy ? { 'aria-describedby': describedBy } : {})}
        className='flex flex-wrap gap-x-4 gap-y-1.5'
      >
        {choices.map(c => (
          <div key={c.value} className='flex items-center gap-2'>
            <RadioGroupItem
              id={`${id}-${c.value}`}
              value={c.value}
              {...{ [says]: c.value }}
            />
            <Label htmlFor={`${id}-${c.value}`} className='text-ui text-ink'>
              <ChoiceWords choice={c} />
            </Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}

/** A row with a list to choose from, for an input with many choices. */
function ListRow({
  row,
  onChange,
}: {
  row: ExportInputRow;
  onChange(next: string): void;
}): React.JSX.Element {
  const id = React.useId();
  return (
    <div
      data-slot='export-input'
      data-input={row.id}
      data-value={row.value}
      className='grid gap-x-3 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center'
    >
      <span id={id} className='text-meta font-[650] text-ink'>
        {row.label}
      </span>
      <Select value={row.value} onValueChange={onChange}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {row.choices.map(c => (
            <SelectItem
              key={c.value}
              value={c.value}
              data-choice={c.value}
              {...(c.note ? { 'data-note': c.note } : {})}
            >
              <ChoiceWords choice={c} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The picture as it will be written, from the file itself, small, with
 *  a checker pattern behind it when the ground is left out. */
function Preview({
  made,
  type,
  clear,
  alt,
}: {
  made: Made;
  type: string;
  clear: boolean;
  alt: string;
}): React.JSX.Element {
  // The last file made, which stays while the next is made, so the
  // dialog keeps its shape as a choice changes.
  const ready = made.status === 'ready' ? made.made.content : null;
  const [content, setContent] = React.useState<string | Blob | null>(null);
  React.useEffect(() => {
    if (ready !== null) setContent(ready);
  }, [ready]);
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (content === null) return;
    const blob =
      typeof content === 'string' ? new Blob([content], { type }) : content;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [content, type]);
  const shown = made.status === 'ready' || made.status === 'busy' ? url : null;
  return (
    <div
      data-slot='export-preview'
      data-clear={clear ? '' : undefined}
      className={cn(
        'grid h-36 place-items-center overflow-hidden rounded-soft border border-rule bg-ground-sunk p-2',
        clear &&
          'bg-[repeating-conic-gradient(var(--lw-rule)_0_25%,var(--lw-ground-raised)_0_50%)] bg-[length:12px_12px]'
      )}
    >
      {shown ? (
        <img
          data-slot='export-preview-image'
          src={shown}
          alt={alt}
          className={cn(
            'max-h-full max-w-full object-contain',
            made.status === 'busy' && 'opacity-50'
          )}
        />
      ) : null}
    </div>
  );
}

/** The body of the dialog, made each time it opens, so it reads the
 *  document, the selection and the marks as they were then. */
function ExportBody({
  exporters: listed,
  fileName: initialName,
  settings,
  onSettingsChange,
}: {
  exporters: readonly Exporter[];
  fileName: string;
  settings: ExportSettings;
  onSettingsChange(next: ExportSettings): void;
}): React.JSX.Element {
  const words = useEditorLabels();
  // The exporters in force, the kind's own among them, and the one way an
  // export is made, which a host's own dialog uses too.
  const exporting = useExport(listed);
  const { exporters, run, exported } = exporting;
  const { ids } = useSelection();
  const pages = usePages();
  // Every page, or only the one shown, for a format that takes a file.
  const [every, setEvery] = React.useState(true);
  const id = React.useId();
  const exporter =
    exporters.find(f => f.id === settings.exporter) ?? exporters[0];
  const [scope, setScope] = React.useState<ExportScope>(
    ids.length > 0 ? 'selection' : 'diagram'
  );
  const choices = settings.choices;
  const [name, setName] = React.useState(initialName);
  const [said, setSaid] = React.useState('');
  const box = React.useRef<HTMLDivElement>(null);
  // The latest settings, so a change made between renders builds on it.
  const latest = React.useRef(settings);
  latest.current = settings;
  const change = (next: Partial<ExportSettings>) => {
    const all = { ...latest.current, ...next };
    latest.current = all;
    onSettingsChange(all);
  };
  const choose = (next: Partial<ExportChoices>) =>
    change({ choices: { ...latest.current.choices, ...next } });
  // What was chosen for this exporter's own inputs, read by value, so
  // settings a host passes as a new object each render make nothing again.
  const chosenKey = JSON.stringify(
    (exporter && settings.inputs[exporter.id]) || NO_INPUTS
  );
  const ownInputs = React.useMemo(
    () => JSON.parse(chosenKey) as Readonly<Record<string, ExportInputValue>>,
    [chosenKey]
  );
  const chooseInput = (input: string, value: ExportInputValue) => {
    if (!exporter) return;
    const inputs = latest.current.inputs;
    change({
      inputs: {
        ...inputs,
        [exporter.id]: { ...inputs[exporter.id], [input]: value },
      },
    });
  };

  // The selection and marks as the dialog opened, so what is shown does
  // not change while it is read.
  const [opened] = React.useState(() => ({ ids }));
  const takes = (o: ExportOption) => exporter?.options.includes(o) === true;
  const picture = exporter?.picture === true;
  const { background, scale, colors, marks } = choices;

  const [made, setMade] = React.useState<Made>({ status: 'busy' });
  // The rows of the exporter's own inputs the file shown was made with.
  const [rows, setRows] = React.useState<{
    exporter: string;
    rows: readonly ExportInputRow[];
  }>({ exporter: '', rows: [] });
  React.useEffect(() => {
    if (!exporter) return;
    let live = true;
    setMade(was => (was.status === 'busy' ? was : { status: 'busy' }));
    // The file, for a format that takes one, when the whole of it is
    // asked for: every page, or the one page of a file that was not read
    // from a plain document.
    const count = pages?.file.pages.length ?? 0;
    const whole =
      pages &&
      exporter.pages &&
      scope === 'diagram' &&
      (count > 1 ? every : !pages.plainDocument)
        ? { file: pages.file, current: pages.current }
        : undefined;
    run(exporter.id, {
      scope,
      choices: { background, colors, scale, marks },
      inputs: ownInputs,
      ...(whole ? { pages: whole } : {}),
    }).then(out => {
      if (!live) return;
      if (out.status === 'made')
        setRows({ exporter: out.exporter, rows: out.rows });
      setMade(
        out.status === 'made'
          ? { status: 'ready', made: out }
          : out.status === 'refused'
            ? { status: 'failed', reason: words.exportRefused }
            : out.status === 'too-large'
              ? { status: 'too-large', box: out.box, fits: out.fits }
              : { status: 'failed', reason: out.reason }
      );
    });
    return () => {
      live = false;
    };
  }, [
    exporter,
    scope,
    run,
    background,
    colors,
    scale,
    marks,
    ownInputs,
    words,
    pages,
    every,
  ]);

  const ready = made.status === 'ready' ? made.made : null;
  const text = ready && typeof ready.content === 'string' ? ready.content : '';

  const copy = () => {
    const clip = (
      navigator as { clipboard?: { writeText(t: string): Promise<void> } }
    ).clipboard;
    if (!clip || !ready) {
      setSaid(words.copyFailed);
      return;
    }
    clip.writeText(text).then(
      () => {
        setSaid(words.copied);
        exported(ready);
      },
      () => setSaid(words.copyFailed)
    );
  };

  const factsBox =
    made.status === 'ready'
      ? made.made.box
      : made.status === 'too-large'
        ? made.box
        : undefined;
  const shownScale = takes('scale') ? scale : 1;
  const size = factsBox ? pictureSize(factsBox, shownScale) : undefined;
  const file = `${safeName(name)}.${exporter?.extension ?? 'txt'}`;
  const shownRows = rows.exporter === exporter?.id ? rows.rows : [];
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
          value={exporter?.id ?? ''}
          onValueChange={next => {
            change({ exporter: next });
            setSaid('');
          }}
          className='grid-cols-2 gap-x-4 gap-y-2'
        >
          {exporters.map(f => (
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
      {opened.ids.length > 0 ||
      (pages && exporter?.pages && pages.file.pages.length > 1) ||
      takes('background') ||
      takes('colors') ||
      exporter?.inputs.length ? (
        <div className='grid gap-3'>
          {opened.ids.length > 0 ? (
            <div data-slot='export-scope' className='grid gap-1'>
              <ChoiceRow
                option='scope'
                name={words.exportScope}
                value={scope}
                choices={[
                  {
                    value: 'selection',
                    label: words.scopeSelection(opened.ids.length),
                  },
                  { value: 'diagram', label: words.scopeDiagram },
                ]}
                onChange={v => setScope(v)}
                says='data-scope'
                describedBy={`${id}-scope-note`}
              />
              <p
                id={`${id}-scope-note`}
                data-slot='export-scope-note'
                className='text-meta text-ink-soft sm:ps-[8.25rem]'
              >
                {words.exportScopeNote}
              </p>
            </div>
          ) : null}
          {pages &&
          exporter?.pages &&
          scope === 'diagram' &&
          pages.file.pages.length > 1 ? (
            <ChoiceRow
              option='pages'
              name={words.exportPages}
              value={every ? 'every' : 'this'}
              choices={[
                {
                  value: 'every',
                  label: words.exportEveryPage(pages.file.pages.length),
                },
                { value: 'this', label: words.exportThisPage },
              ]}
              onChange={v => setEvery(v === 'every')}
              says='data-pages'
            />
          ) : null}
          {takes('background') ? (
            <ChoiceRow
              option='background'
              name={words.exportBackground}
              value={choices.background ? 'kept' : 'clear'}
              choices={[
                { value: 'kept', label: words.backgroundKept },
                { value: 'clear', label: words.backgroundClear },
              ]}
              onChange={v => choose({ background: v === 'kept' })}
            />
          ) : null}
          {takes('colors') ? (
            <ChoiceRow
              option='colors'
              name={words.exportColors}
              value={choices.colors}
              choices={[
                { value: 'canvas', label: words.colorsCanvas },
                { value: 'light', label: words.colorsLight },
                { value: 'dark', label: words.colorsDark },
              ]}
              onChange={v => choose({ colors: v })}
            />
          ) : null}
          {takes('scale') ? (
            <ChoiceRow
              option='scale'
              name={words.exportScale}
              value={String(choices.scale)}
              choices={EXPORT_SCALES.map(s => ({
                value: String(s),
                label: words.scaleLabel(s),
              }))}
              onChange={v => choose({ scale: Number(v) })}
            />
          ) : null}
          {takes('marks') ? (
            <ChoiceRow
              option='marks'
              name={words.exportMarks}
              value={choices.marks ? 'drawn' : 'left-out'}
              choices={[
                { value: 'drawn', label: words.marksDrawn },
                { value: 'left-out', label: words.marksLeftOut },
              ]}
              onChange={v => choose({ marks: v === 'drawn' })}
            />
          ) : null}
          {shownRows.map(row =>
            row.choices.length > MOST_CHOICES_ACROSS ? (
              <ListRow
                key={row.id}
                row={row}
                onChange={v => chooseInput(row.id, v)}
              />
            ) : (
              <ChoiceRow
                key={row.id}
                slot='input'
                option={row.id}
                name={row.label}
                value={row.value}
                choices={row.choices}
                onChange={v => chooseInput(row.id, v)}
              />
            )
          )}
        </div>
      ) : null}
      {picture && exporter ? (
        <div className='grid gap-1.5'>
          <Preview
            made={made}
            type={exporter.type}
            clear={takes('background') && !background}
            alt={words.exportPreview}
          />
          <p
            data-slot='export-facts'
            aria-live='polite'
            className='min-h-[1.4em] text-meta text-ink-soft'
          >
            {size
              ? takes('scale')
                ? words.exportPixels(size.pixels.w, size.pixels.h)
                : words.exportUnits(size.units.w, size.units.h)
              : ''}
          </p>
          {made.status === 'too-large' && size ? (
            <div data-slot='export-limit'>
              <FieldProblem
                id={`${id}-limit`}
                text={words.exportTooLarge({
                  scale,
                  width: size.pixels.w,
                  height: size.pixels.h,
                  limit: exporter.maxPixels ?? size.pixels.w * size.pixels.h,
                  ...(exporter.maxSide !== undefined &&
                  Math.max(size.pixels.w, size.pixels.h) > exporter.maxSide
                    ? { side: exporter.maxSide }
                    : {}),
                  fits: made.fits,
                })}
              />
            </div>
          ) : null}
        </div>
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
            .{exporter?.extension}
          </span>
        </div>
      </div>
      {made.status === 'failed' ? (
        <FieldProblem
          id={`${id}-failed`}
          text={words.exportFailed(made.reason)}
        />
      ) : picture || made.status === 'too-large' ? null : ready &&
        typeof ready.content !== 'string' ? (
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
              'w-full min-w-0 resize-none rounded-soft border border-rule-strong bg-ground-sunk p-2 font-code text-[0.75rem] leading-[1.5] text-ink',
              'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)]'
            )}
          />
        </div>
      )}
      {ready && ready.warnings.length > 0 ? (
        <div
          className='grid gap-1'
          data-slot='export-warnings'
          data-grade={exporter?.grade ?? 'whole'}
        >
          <h3 className='text-meta font-[650] text-ink'>
            {(exporter?.grade ?? 'whole') === 'whole'
              ? words.exportNotes
              : words.exportWarnings}
          </h3>
          <ul className='m-0 grid list-none gap-1 p-0 text-meta text-ink'>
            {ready.warnings.map((w, i) => (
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
          disabled={!ready || !exporter}
          onClick={() => {
            if (!ready || !exporter) return;
            download(ready.content, file, exporter.type);
            exported(ready);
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
  /** The exporters: a list in place of the defaults, or a function from
   *  the defaults to the list. PNG comes this way, from the host. */
  exporters?:
    | readonly Exporter[]
    | ((defaults: readonly Exporter[]) => readonly Exporter[]);
  /** The file name without its extension. Default `diagram`. */
  fileName?: string;
  /** What the dialog remembers, held by the host: the exporter chosen,
   *  the picture's choices and each exporter's inputs. Each change is
   *  reported through `onSettingsChange`. Absent: the dialog keeps them
   *  itself for as long as it is mounted, which in the editor is the
   *  editor's life. */
  settings?: ExportSettings;
  /** Called with the settings each time a choice changes. */
  onSettingsChange?: (settings: ExportSettings) => void;
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The export dialog: choose an exporter (Drawsmith JSON, Mermaid, draw.io, SVG and
 * whatever a host adds), the whole diagram or the selection, and for a
 * picture the ground, the colours, the size and the live states, and
 * whatever inputs the exporter declares for itself; see a
 * small preview of the very file, its size, and what the exporter cannot
 * keep; then download it or copy its text, which the root's `onExported`
 * is told. Files are made by `useExport`, through the root's `onExport`.
 * The choices, and what was chosen for each exporter's inputs, are kept
 * while the dialog stays mounted, or by the host through `settings`, so a
 * second export starts from the first. Mermaid's writer is loaded only
 * when Mermaid is chosen, and draw.io's only when draw.io is.
 */
export function ExportDialog({
  open,
  onOpenChange,
  exporters: given,
  fileName = 'diagram',
  settings: held,
  onSettingsChange,
  className,
}: ExportDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const exporters = React.useMemo(() => {
    const defaults = defaultExporters(words, labels.shape);
    if (given === undefined) return defaults;
    return typeof given === 'function' ? given(defaults) : given;
  }, [words, labels, given]);
  const focusBack = useFocusBack();
  // Kept for the dialog's life, which is the editor's, unless the host
  // holds them: never in the document, never in the browser's storage.
  const [own, setOwn] = React.useState(DEFAULT_EXPORT_SETTINGS);
  const settings = held ?? own;
  const latestChange = React.useRef(onSettingsChange);
  latestChange.current = onSettingsChange;
  const change = React.useCallback((next: ExportSettings) => {
    setOwn(next);
    latestChange.current?.(next);
  }, []);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='export'
        closeLabel={words.close}
        onCloseAutoFocus={focusBack}
        className={cn(
          'max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto',
          className
        )}
      >
        <DialogHeader>
          <DialogTitle>{words.exportTitle}</DialogTitle>
          <DialogDescription>{words.exportDescription}</DialogDescription>
        </DialogHeader>
        {open ? (
          <ExportBody
            exporters={exporters}
            fileName={fileName}
            settings={settings}
            onSettingsChange={change}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
