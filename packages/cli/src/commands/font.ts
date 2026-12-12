/* `drawsmith font add <files...>`: builds a host's font into a module its
   font set imports, and says what it covered. A command of its own shape,
   with no diagrams to report on, so it reads its own arguments. */

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { UsageError } from '../args';
import type { CliIo } from '../files';
import {
  type BuildFontOptions,
  buildFontModule,
  MissingHarfBuzz,
} from '../font/build';
import { FONT_HELP } from '../help';

const OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  out: { type: 'string', short: 'o' },
  format: { type: 'string' },
  family: { type: 'string' },
  weight: { type: 'string' },
  italic: { type: 'boolean' },
  upright: { type: 'boolean' },
  constant: { type: 'string' },
  'unicode-range': { type: 'string', multiple: true },
  instance: { type: 'boolean' },
  'allow-restricted': { type: 'boolean' },
  quiet: { type: 'boolean', short: 'q' },
} as const;

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

/** Runs `drawsmith font <subcommand>`; gives the exit code. */
export async function font(
  argv: readonly string[],
  io: CliIo
): Promise<number> {
  const [sub, ...rest] = argv;
  if (sub === undefined || sub === '--help' || sub === '-h') {
    io.stdout(FONT_HELP);
    return sub === undefined ? 2 : 0;
  }
  if (sub !== 'add')
    throw new UsageError(
      `Unknown font command "${sub}". Run drawsmith font --help.`
    );
  let parsed: ReturnType<
    typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>
  >;
  try {
    parsed = parseArgs({
      args: [...rest],
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    throw new UsageError(
      error instanceof Error ? error.message : String(error)
    );
  }
  const v = parsed.values;
  if (v.help) {
    io.stdout(FONT_HELP);
    return 0;
  }
  const files = parsed.positionals;
  if (files.length === 0)
    throw new UsageError(
      'Give the font file to add: drawsmith font add <file>.'
    );
  const format = v.format ?? 'ts';
  if (format !== 'ts' && format !== 'js' && format !== 'json')
    throw new UsageError(`--format takes ts, js or json, not "${format}".`);
  let weight: number | undefined;
  if (v.weight !== undefined) {
    weight = Number(v.weight);
    if (!Number.isFinite(weight) || weight < 1 || weight > 1000)
      throw new UsageError(
        `--weight takes a CSS weight from 1 to 1000, not "${v.weight}".`
      );
  }
  if (v.italic && v.upright)
    throw new UsageError('Give --italic or --upright, not both.');
  const ranges = v['unicode-range'] ?? [];
  if (ranges.length > 0 && ranges.length !== files.length)
    throw new UsageError(
      `Give one --unicode-range for each file (${files.length}), in the same order, or none.`
    );
  const inputs = [];
  for (const [i, file] of files.entries()) {
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(resolve(io.cwd, file)));
    } catch {
      throw new UsageError(`Cannot read the font file ${file}.`);
    }
    inputs.push({
      bytes,
      name: file,
      ...(ranges[i] ? { unicodeRange: ranges[i] } : {}),
    });
  }
  const options: BuildFontOptions = {
    format,
    ...(v.family !== undefined ? { family: v.family } : {}),
    ...(weight !== undefined ? { weight } : {}),
    ...(v.italic ? { italic: true } : v.upright ? { italic: false } : {}),
    ...(v.constant !== undefined ? { constant: v.constant } : {}),
    ...(v['allow-restricted'] ? { allowRestricted: true } : {}),
    ...(v.instance ? { instance: true } : {}),
  };
  let built: Awaited<ReturnType<typeof buildFontModule>>;
  try {
    built = await buildFontModule(inputs, options);
  } catch (error) {
    if (error instanceof MissingHarfBuzz) {
      io.stderr(`drawsmith: ${error.message}\n`);
      return 2;
    }
    if (error instanceof Error && error.name === 'FontBuildError') {
      const code = (error as Error & { code?: string }).code;
      io.stderr(
        `drawsmith: ${error.message}` +
          (code === 'restricted'
            ? '. Build it anyway only if its licence allows embedding it in what you publish: --allow-restricted.\n'
            : '\n')
      );
      return code === 'restricted' ? 1 : 2;
    }
    throw error;
  }
  const out = resolve(io.cwd, v.out ?? built.fileName);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, built.module);
  // inside the folder, relative; outside it, whole
  const shown = (path: string) => {
    const r = relative(io.cwd, path).split('\\').join('/');
    return r.startsWith('../') ? path : r;
  };
  const instances: string[] = [];
  if (built.instances) {
    const base = out.replace(/\.(ts|m?js|json)$/, '');
    for (const [i, bytes] of built.instances.entries()) {
      const path =
        built.instances.length === 1 ? `${base}.ttf` : `${base}-${i + 1}.ttf`;
      await writeFile(path, bytes);
      instances.push(shown(path));
    }
  }
  if (!v.quiet) {
    const face = built.face;
    const lines = [
      `${face.family} ${face.weight}${face.italic ? ' italic' : ''}: ${shown(out)}`,
    ];
    built.reports.forEach((r, i) => {
      const s = r.scripts;
      const counts = [
        ['Latin', s.latin],
        ['Greek', s.greek],
        ['Cyrillic', s.cyrillic],
        ['Arabic', s.arabic],
        ['other', s.other],
      ]
        .filter(([, n]) => (n as number) > 0)
        .map(([name, n]) => `${name} ${n}`)
        .join(', ');
      lines.push(
        `  ${files[i]} (${r.format}${r.info.axes.length ? ', variable' : ''}): ${r.permission}`,
        `    measured: ${counts || 'nothing'} characters`,
        r.notCovered > 0
          ? `    not measured: ${r.notCovered} characters of scripts the measurer cannot shape (estimated when drawn)`
          : '    not measured: none',
        ...(Object.keys(r.instance).length
          ? [
              `    instance: ${Object.entries(r.instance)
                .map(([k, n]) => `${k} ${n}`)
                .join(', ')}`,
            ]
          : []),
        ...(r.heldAxes.length
          ? [
              `    held at their defaults: ${r.heldAxes.map(a => a.tag).join(', ')}; a page drawing other values of them draws differently from the measure`,
            ]
          : [])
      );
    });
    lines.push(
      `  table: ${built.reports.reduce((n, r) => n + r.tableLength, 0).toLocaleString('en')} characters, ${kb(built.gzipBytes)} gzipped`
    );
    if (instances.length)
      lines.push(`  static instance for PNG export: ${instances.join(', ')}`);
    // a JavaScript module was written as .js before, which Node reads as
    // CommonJS in a project without "type": "module"
    const earlier = out.replace(/\.mjs$/, '.js');
    if (v.out === undefined && earlier !== out && existsSync(earlier))
      lines.push(
        `  ${shown(earlier)}, written before, is left as it was: import ${shown(out)} in its place`
      );
    else if (!instances.length && built.reports.some(r => r.info.axes.length))
      lines.push(
        '  a PNG renderer draws a variable font at its default instance only: add --instance for a static file of this weight'
      );
    io.stdout(`${lines.join('\n')}\n`);
  }
  return 0;
}
