/* Reading the command line with node:util's parseArgs, which Node 22 and
   Bun both have. Every mistake becomes a UsageError, which ends the run
   with exit code 2. */

import { parseArgs } from 'node:util';
import type { PdfPaper } from '@drawsmith/export/pdf';
import { INPUT_FORMATS, type InputFormat } from './files';
import {
  CHECK_HELP,
  CONVERT_HELP,
  LAYOUT_HELP,
  RENDER_HELP,
  TOOL_HELP,
} from './help';

/** A mistake in how the command was called: exit code 2. */
export class UsageError extends Error {
  override readonly name: string = 'UsageError';
}

/** The four commands. */
export const COMMANDS = ['render', 'convert', 'check', 'layout'] as const;
export type Command = (typeof COMMANDS)[number];

/** Colours a picture can be drawn with, by the names renderDiagram's
 *  `colors` option takes. */
export const COLORS = ['light', 'dark', 'system', 'page'] as const;
export type ColorsName = (typeof COLORS)[number];

/** The Mermaid types `convert --type` takes, as `toMermaid` names them. */
export const MERMAID_TYPES = [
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
] as const;
export type MermaidTypeName = (typeof MERMAID_TYPES)[number];

/** The papers `--paper` takes: `fit`, then the sheets of `PAPER_SIZES`
 *  in `@drawsmith/export/pdf`, an optional peer this list cannot load. */
export const PAPERS: readonly Extract<PdfPaper, string>[] = [
  'fit',
  'a4',
  'letter',
  'a3',
];

export const DIRECTIONS = ['TB', 'BT', 'LR', 'RL'] as const;
export type DirectionName = (typeof DIRECTIONS)[number];

/** Options every command takes. */
export interface CommonOptions {
  files: string[];
  quiet: boolean;
  json: boolean;
  verbose: boolean;
  /** Modules exporting a pack, as given, in order. */
  packs: string[];
  /** The format every input holds, in place of what its name or its
   *  first line says. */
  from?: InputFormat;
}

export interface RenderOptions extends CommonOptions {
  command: 'render';
  out?: string;
  colors: ColorsName[];
  background: boolean;
  direction?: DirectionName;
  title?: string;
  format: 'svg' | 'png' | 'pdf';
  scale?: number;
  /** For PDF: the paper, a page the diagram's own size or a sheet. */
  paper?: Extract<PdfPaper, string>;
  /** For PNG and PDF: font files to draw with after the bundled ones, as
   *  given. */
  fallbackFonts: string[];
  /** A module exporting a font set, as given. */
  fontSet?: string;
  /** A JSON file of theme overrides, as given. */
  theme?: string;
  /** A JSON file of marks by element id, as given. */
  marks?: string;
  /** For a file of pages: the page to read, by its id, its name or its
   *  place counted from 1. Absent: every page. */
  page?: string;
  strict: boolean;
}

export interface ConvertOptions extends CommonOptions {
  command: 'convert';
  to: 'mermaid' | 'json' | 'drawio';
  /** The Mermaid type to write, for `--to mermaid`. Absent: the type each
   *  document was read from, or the one chosen for it. */
  type?: MermaidTypeName;
  out?: string;
  /** For a file of pages: the page to read, by its id, its name or its
   *  place counted from 1. Absent: every page. */
  page?: string;
  strict: boolean;
}

export interface CheckOptions extends CommonOptions {
  command: 'check';
  strict: boolean;
}

export interface LayoutOptions extends CommonOptions {
  command: 'layout';
  write: boolean;
  out?: string;
  fresh: boolean;
  /** A module exporting a font set, as given. */
  fontSet?: string;
}

/** What the command line asked for. */
export type Parsed =
  | { command: 'help'; text: string; json: boolean }
  | { command: 'version'; json: boolean }
  | RenderOptions
  | ConvertOptions
  | CheckOptions
  | LayoutOptions;

const HELP: Record<Command, string> = {
  render: RENDER_HELP,
  convert: CONVERT_HELP,
  check: CHECK_HELP,
  layout: LAYOUT_HELP,
};

type OptionSpec = {
  type: 'string' | 'boolean';
  short?: string;
  multiple?: boolean;
};

const COMMON: Record<string, OptionSpec> = {
  help: { type: 'boolean', short: 'h' },
  quiet: { type: 'boolean', short: 'q' },
  json: { type: 'boolean' },
  verbose: { type: 'boolean' },
  from: { type: 'string' },
  version: { type: 'boolean', short: 'v' },
  pack: { type: 'string', multiple: true },
};

const OPTIONS: Record<Command, Record<string, OptionSpec>> = {
  render: {
    out: { type: 'string', short: 'o' },
    colors: { type: 'string' },
    background: { type: 'boolean' },
    'no-background': { type: 'boolean' },
    direction: { type: 'string' },
    title: { type: 'string' },
    to: { type: 'string' },
    scale: { type: 'string' },
    'fallback-font': { type: 'string', multiple: true },
    paper: { type: 'string' },
    'font-set': { type: 'string' },
    theme: { type: 'string' },
    marks: { type: 'string' },
    page: { type: 'string' },
    strict: { type: 'boolean' },
  },
  convert: {
    to: { type: 'string' },
    type: { type: 'string' },
    out: { type: 'string', short: 'o' },
    page: { type: 'string' },
    strict: { type: 'boolean' },
  },
  check: {
    strict: { type: 'boolean' },
  },
  layout: {
    write: { type: 'boolean', short: 'w' },
    out: { type: 'string', short: 'o' },
    fresh: { type: 'boolean' },
    'font-set': { type: 'string' },
  },
};

function isCommand(word: string | undefined): word is Command {
  return (COMMANDS as readonly string[]).includes(word ?? '');
}

/** The help text for the tool, or for one command. */
export function helpText(command?: string): string {
  return isCommand(command) ? HELP[command] : TOOL_HELP;
}

/** Makes parseArgs' own messages read like ours: no codes, a full stop. */
function usageMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const first = text.split('\n')[0] ?? text;
  const clean = first
    .replace(/^Unknown option '(.+?)'.*$/, 'Unknown option $1.')
    .replace(
      /^Option '(.+?)' argument missing$/,
      'The option $1 needs a value.'
    )
    .replace(
      /^Option '(.+?)' argument is ambiguous.*$/,
      'The option $1 needs a value.'
    );
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  flag: string
): T {
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new UsageError(
    `${flag} must be one of ${allowed.join(', ')}, not ${JSON.stringify(value)}.`
  );
}

/** Reads `--colors light,dark` into a list without repeats, in order. */
export function parseColors(value: string | undefined): ColorsName[] {
  if (value === undefined) return ['system'];
  const out: ColorsName[] = [];
  for (const part of value.split(',')) {
    const name = part.trim();
    if (name === '') continue;
    const colors = oneOf(name, COLORS, '--colors');
    if (!out.includes(colors)) out.push(colors);
  }
  if (out.length === 0)
    throw new UsageError(
      '--colors needs at least one of light, dark, system, page.'
    );
  return out;
}

function parseScale(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 16 || value.trim() === '')
    throw new UsageError(
      `--scale must be a number above 0 and at most 16, not ${JSON.stringify(value)}.`
    );
  return n;
}

/** Reads the arguments after `drawsmith`. Throws UsageError. */
export function parseCommandLine(argv: readonly string[]): Parsed {
  const json = argv.includes('--json');
  const [first, ...rest] = argv;
  if (first === undefined) return { command: 'help', text: TOOL_HELP, json };
  if (first === '--version' || first === '-v')
    return { command: 'version', json };
  if (first === '--help' || first === '-h')
    return { command: 'help', text: TOOL_HELP, json };
  if (first === 'help') {
    const topic = rest[0];
    if (topic !== undefined && !isCommand(topic))
      throw new UsageError(
        `There is no command called ${JSON.stringify(topic)}. The commands are ${COMMANDS.join(', ')}.`
      );
    return { command: 'help', text: helpText(topic), json };
  }
  if (!isCommand(first)) {
    if (first.startsWith('-'))
      throw new UsageError(
        `Name a command before the options: ${COMMANDS.join(', ')}.`
      );
    throw new UsageError(
      `There is no command called ${JSON.stringify(first)}. The commands are ${COMMANDS.join(', ')}.`
    );
  }
  const command: Command = first;

  let values: Record<string, string | string[] | boolean | undefined>;
  let positionals: string[];
  try {
    const parsed = parseArgs({
      args: rest,
      options: { ...COMMON, ...OPTIONS[command] },
      allowPositionals: true,
      strict: true,
    });
    values = parsed.values as typeof values;
    positionals = parsed.positionals;
  } catch (error) {
    throw new UsageError(
      `${usageMessage(error)} See drawsmith ${command} --help.`
    );
  }

  if (values.help) return { command: 'help', text: HELP[command], json };
  if (values.version) return { command: 'version', json };

  const str = (key: string): string | undefined =>
    typeof values[key] === 'string' ? (values[key] as string) : undefined;
  const flag = (key: string): boolean => values[key] === true;

  if (positionals.length === 0)
    throw new UsageError(
      `Name at least one file or pattern. See drawsmith ${command} --help.`
    );
  const packs = (values.pack as string[] | undefined) ?? [];
  if (packs.includes('')) throw new UsageError('--pack needs a module.');
  const from = str('from');
  const common: CommonOptions = {
    files: positionals,
    quiet: flag('quiet'),
    json: flag('json'),
    verbose: flag('verbose'),
    packs,
    ...(from !== undefined
      ? { from: oneOf(from, INPUT_FORMATS, '--from') }
      : {}),
  };
  const out = str('out');
  if (out === '') throw new UsageError('--out needs a folder.');
  const fontSet = str('font-set');
  if (fontSet === '') throw new UsageError('--font-set needs a module.');
  const page = str('page');
  if (page === '') throw new UsageError('--page needs a page.');
  const picked = page !== undefined ? { page } : {};

  switch (command) {
    case 'render': {
      const format = oneOf(str('to') ?? 'svg', ['svg', 'png', 'pdf'], '--to');
      const scale = parseScale(str('scale'));
      if (scale !== undefined && format !== 'png')
        throw new UsageError('--scale applies only with --to png.');
      const fallbackFonts =
        (values['fallback-font'] as string[] | undefined) ?? [];
      if (fallbackFonts.length > 0 && format === 'svg')
        throw new UsageError(
          '--fallback-font applies only with --to png or pdf: an SVG names its fonts and whatever shows it draws them with its own.'
        );
      const paperGiven = str('paper');
      if (paperGiven !== undefined && format !== 'pdf')
        throw new UsageError('--paper applies only with --to pdf.');
      const paper =
        paperGiven === undefined
          ? undefined
          : oneOf(paperGiven, PAPERS, '--paper');
      const direction = str('direction');
      const colors = parseColors(str('colors'));
      if (format !== 'svg' && colors.includes('page'))
        throw new UsageError(
          `A ${format.toUpperCase()} needs colours of its own: use --colors light, dark or system, not page.`
        );
      if (flag('background') && flag('no-background'))
        throw new UsageError('Give --background or --no-background, not both.');
      const title = str('title');
      const theme = str('theme');
      if (theme === '') throw new UsageError('--theme needs a file.');
      const marks = str('marks');
      if (marks === '') throw new UsageError('--marks needs a file.');
      return {
        command,
        ...common,
        ...(out !== undefined ? { out } : {}),
        colors,
        background: !flag('no-background'),
        ...(direction !== undefined
          ? {
              direction: oneOf(
                direction.toUpperCase() === 'TD'
                  ? 'TB'
                  : direction.toUpperCase(),
                DIRECTIONS,
                '--direction'
              ),
            }
          : {}),
        ...(title !== undefined ? { title } : {}),
        format,
        ...(scale !== undefined ? { scale } : {}),
        ...(paper !== undefined ? { paper } : {}),
        fallbackFonts,
        ...(fontSet !== undefined ? { fontSet } : {}),
        ...(theme !== undefined ? { theme } : {}),
        ...(marks !== undefined ? { marks } : {}),
        ...picked,
        strict: flag('strict'),
      };
    }
    case 'convert': {
      const to = str('to');
      if (to === undefined)
        throw new UsageError(
          'convert needs --to mermaid, --to json or --to drawio.'
        );
      const type = str('type');
      if (type !== undefined && to !== 'mermaid')
        throw new UsageError(
          '--type names a Mermaid type, so it goes with --to mermaid.'
        );
      return {
        command,
        ...common,
        to: oneOf(to, ['mermaid', 'json', 'drawio'], '--to'),
        ...(type !== undefined
          ? { type: oneOf(type, MERMAID_TYPES, '--type') }
          : {}),
        ...(out !== undefined ? { out } : {}),
        ...picked,
        strict: flag('strict'),
      };
    }
    case 'check':
      return { command, ...common, strict: flag('strict') };
    case 'layout': {
      const write = flag('write');
      if (write && out !== undefined)
        throw new UsageError('Give --write or --out, not both.');
      return {
        command,
        ...common,
        write,
        ...(out !== undefined ? { out } : {}),
        fresh: flag('fresh'),
        ...(fontSet !== undefined ? { fontSet } : {}),
      };
    }
  }
}
