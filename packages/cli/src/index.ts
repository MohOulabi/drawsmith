/* @drawsmith/cli: the `drawsmith` command, and `run` for calling it from
   code. Only argument reading, file finding and messages are loaded at
   start; each command loads the parts of @drawsmith/core it needs when it
   runs, so `--help` and `check` never load the layout or drawing code. */

import { readFileSync } from 'node:fs';
import { type Parsed, parseCommandLine, UsageError } from './args';
import type { CliRunOptions } from './commands/context';
import { type CliIo, collectInputs } from './files';
import { Printer } from './printer';
import { exitCodeOf, type FileReport, jsonReport } from './report';

export type { CliRunOptions } from './commands/context';
export type { CliIo } from './files';
export type {
  FileReport,
  FileStatus,
  Problem,
  RunReport,
  Severity,
} from './report';

/** The package's version, read from its package.json. */
export function version(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as { version?: unknown };
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Reads standard input to the end as UTF-8. */
async function readAll(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream)
    chunks.push(
      typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer)
    );
  return Buffer.concat(chunks).toString('utf8');
}

/** The real world: this process's folder, streams and GITHUB_ACTIONS. */
function processIo(): CliIo {
  return {
    cwd: process.cwd(),
    githubActions: (process.env.GITHUB_ACTIONS ?? '') !== '',
    windows: process.platform === 'win32',
    readStdin: () => readAll(process.stdin),
    stdout: chunk => {
      process.stdout.write(chunk);
    },
    stderr: text => {
      process.stderr.write(text);
    },
  };
}

/** Whether the command writes a diagram, document or Mermaid text to
 *  standard output. */
function writesToStdout(parsed: Parsed, stdin: boolean): boolean {
  switch (parsed.command) {
    case 'render':
      return stdin;
    case 'convert':
      return parsed.out === undefined || stdin;
    case 'layout':
      return (!parsed.write && parsed.out === undefined) || stdin;
    default:
      return false;
  }
}

/**
 * Runs the command line given (the arguments after `drawsmith`) and gives
 * the exit code: 0 when all went well, 1 when an input was invalid or
 * failed, 2 when the command was called wrongly. Never throws. `options`
 * gives what a command line cannot, such as a scene transform.
 */
export async function run(
  argv: readonly string[],
  io: CliIo = processIo(),
  options: CliRunOptions = {}
): Promise<number> {
  const verbose = argv.includes('--verbose');
  const json = argv.includes('--json');
  const command = argv[0] ?? '';
  try {
    if (command === 'font') {
      const { font } = await import('./commands/font');
      return await font(argv.slice(1), io);
    }
    return await runParsed(parseCommandLine(argv), io, options);
  } catch (error) {
    if (error instanceof UsageError) {
      if (json) io.stdout(jsonReport(command, 2, [], error.message));
      io.stderr(`drawsmith: ${error.message}\n`);
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(
      `drawsmith: something went wrong that should not have: ${message}\n`
    );
    if (verbose && error instanceof Error && error.stack)
      io.stderr(`${error.stack}\n`);
    else io.stderr('Run again with --verbose for the details.\n');
    return 1;
  }
}

/** Refuses lists of the host's definitions that cannot be used, before any
 *  input is read, naming each problem. The engine is loaded only when a
 *  list is given. */
async function checkParts(options: CliRunOptions): Promise<void> {
  if (!options.shapes && !options.layouts && !options.kinds && !options.rules)
    return;
  const { registriesOf } = await import('@drawsmith/core');
  try {
    registriesOf(options);
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : String(error)
    );
  }
}

/** `given` with the packs of the `--pack` modules: the lists given from
 *  code first, then each pack's in the order of the flags, and the packs'
 *  icons before any given from code. Two definitions of one kind with one
 *  name are a usage mistake (exit 2). */
async function withPacks(
  given: CliRunOptions,
  modules: readonly string[],
  cwd: string
): Promise<CliRunOptions> {
  if (modules.length === 0) return given;
  const packs = await (await import('./pack')).readPacks(modules, cwd);
  const { combinePacks } = await import('@drawsmith/core/svg');
  const { shapes, layouts, kinds, rules, icons } = given;
  try {
    const all = combinePacks([
      { shapes, layouts, kinds, rules },
      ...packs,
      { icons },
    ]);
    return {
      ...given,
      ...(all.shapes ? { shapes: all.shapes } : {}),
      ...(all.layouts ? { layouts: all.layouts } : {}),
      ...(all.kinds ? { kinds: all.kinds } : {}),
      ...(all.rules ? { rules: all.rules } : {}),
      ...(all.icons ? { icons: all.icons } : {}),
    };
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : String(error)
    );
  }
}

async function runParsed(
  parsed: Parsed,
  io: CliIo,
  given: CliRunOptions
): Promise<number> {
  if (parsed.command === 'help') {
    io.stdout(parsed.text);
    return 0;
  }
  if (parsed.command === 'version') {
    io.stdout(`${version()}\n`);
    return 0;
  }
  const options = await withPacks(given, parsed.packs, io.cwd);
  await checkParts(options);
  // A --font-set module wins over the font set given from code.
  const setModule =
    parsed.command === 'render' || parsed.command === 'layout'
      ? parsed.fontSet
      : undefined;
  const fontSet = setModule
    ? await (await import('./font-set')).readFontSet(setModule, io.cwd)
    : undefined;
  /* The built-in icons are drawn with unless the host gave its own from
     code, as the bundled fonts are measured with unless a font set is
     given. Only the commands that size nodes load them. */
  let icons: CliRunOptions['icons'];
  if (
    (parsed.command === 'render' || parsed.command === 'layout') &&
    !given.icons
  ) {
    icons = (await import('@drawsmith/icons/all')).builtinIconSet;
    // A pack's icons are drawn first, then the built-in ones.
    if (options.icons)
      icons = (await import('@drawsmith/core/svg')).combineIcons([
        options.icons,
        icons,
      ]);
  }

  const { inputs, unmatched } = await collectInputs(parsed.files, io);
  const stdin = inputs.some(i => i.shown === '-');
  const fileCount = inputs.length;
  const toStdout = writesToStdout(parsed, stdin);

  if (parsed.command === 'render' && stdin && parsed.colors.length > 1)
    throw new UsageError(
      'Standard output holds one picture: give one colour mode with -, or write files.'
    );
  if (
    (parsed.command === 'convert' || parsed.command === 'layout') &&
    toStdout &&
    !stdin &&
    fileCount + unmatched.length > 1
  )
    throw new UsageError(
      parsed.command === 'convert'
        ? 'Several inputs need a folder to write to: add --out.'
        : 'Several inputs need --write or --out.'
    );
  if (
    stdin &&
    fileCount > 1 &&
    parsed.command !== 'check' &&
    parsed.command !== 'render'
  )
    throw new UsageError('Read - on its own, or files on their own, not both.');
  if (parsed.json && toStdout && parsed.command !== 'check')
    throw new UsageError(
      '--json prints to standard output, which is taken by what is written; write to files instead.'
    );

  const printer = new Printer(io, {
    quiet: parsed.quiet,
    json: parsed.json,
    verbose: parsed.verbose,
    contentOnStdout: toStdout,
  });
  for (const report of unmatched) printer.file(report);
  const ctx = {
    io,
    printer,
    inputs,
    options: {
      ...options,
      ...(fontSet ? { fontSet } : {}),
      ...(icons ? { icons } : {}),
    },
  };

  let reports: FileReport[];
  switch (parsed.command) {
    case 'render': {
      const { render } = await import('./commands/render');
      reports = await render(parsed, ctx);
      break;
    }
    case 'convert': {
      const { convert } = await import('./commands/convert');
      reports = await convert(parsed, ctx);
      break;
    }
    case 'check': {
      const { check } = await import('./commands/check');
      reports = await check(parsed, ctx);
      break;
    }
    case 'layout': {
      const { layout } = await import('./commands/layout');
      reports = await layout(parsed, ctx);
      break;
    }
  }
  const all = [...unmatched, ...reports];
  const code = exitCodeOf(all);
  printer.summary(parsed.command, all);
  if (parsed.json) io.stdout(jsonReport(parsed.command, code, all));
  return code;
}
