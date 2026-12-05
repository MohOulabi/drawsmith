/* Size budgets. For every entry a package exports, bundles what a consumer
   would load from it and prints the gzipped size; fails when an entry with a
   budget in size-budgets.json goes over it.

   How it measures, the same way react-brackets does:
   - the built ESM file (dist/, so run `bun run build` first) is bundled with
     Bun.build, minified, for the browser;
   - its dependencies are bundled in, @drawsmith/* ones included, because the
     consumer loads them too; peer dependencies (React) are left out, and so
     is anything a budget lists under `external`;
   - the result is gzipped at level 9; 1 kB is 1024 bytes;
   - a non-JavaScript entry (CSS, a JSON table) is gzipped as it is;
   - a pattern export (`./text/faces/*`) is measured once per built file it
     matches.
   An entry that cannot be bundled for the browser (it imports Node built-ins)
   is bundled for Node instead and marked so.

   A budget may also name entries the measured entry must never load
   (`mustNotLoad`): the check fails when its bundle shares a file with
   theirs, however small, so core's main entry can never pull in a font
   table. With `mayLoadCommon`, a file every one of those entries loads is
   allowed: the Mermaid front end shares its files with every type's reader
   it loads on demand, and may load nothing that only some readers load.
   `mustNotLoadOwn` names entries whose own files are forbidden and whose
   shared chunks are not, so no editor loads the kind kit's test tool.

   Module budgets cover self-contained modules that have no entry point of
   their own: the module's index.ts is bundled from source the same way. A
   module whose folder does not exist yet is skipped, with a note.

   Usage: bun scripts/check-size.ts [--root <repository root>] */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { argument, listPackages, type Workspace } from './lib/workspace';

interface Budget {
  entry: string;
  limitKb: number;
  warnKb?: number;
  external?: string[];
  /* Entries whose files this entry must never load, as export patterns
     (`@drawsmith/core/text/faces/*`): checked whatever the sizes are. */
  mustNotLoad?: string[];
  /* With `mustNotLoad`: files that every entry behind a pattern loads (the
     base they all stand on, such as the front end that loads them on
     demand) may be loaded too; anything only some of them load may not. */
  mayLoadCommon?: boolean;
  /* Entries whose own files this entry must never load, as `mustNotLoad`
     but with the files under a `dist/shared/` folder allowed, which the
     build splits out because several entries load them. For an entry that
     stands on the same code as this one, as a kind's test tool stands on
     the store and commands an editor loads. */
  mustNotLoadOwn?: string[];
  /* Packages that must never end up in this entry's bundle, by name:
     checked whatever the sizes are. */
  mustNotBundle?: string[];
  source: string;
}

interface ModuleBudget {
  module: string;
  folder: string;
  limitKb: number;
  warnKb?: number;
  source: string;
}

interface Row {
  entry: string;
  minified: number;
  gzipped: number;
  note: string;
  budget?: Pick<Budget, 'limitKb' | 'warnKb' | 'external' | 'source'>;
  status: 'ok' | 'warn' | 'over' | 'error' | '-';
  /* The files the bundle was built from, as absolute paths. */
  inputs: string[];
}

const ROOT = resolve(argument('root') ?? join(import.meta.dir, '..'));
const BUDGET_FILE: { budgets: Budget[]; modules?: ModuleBudget[] } = JSON.parse(
  readFileSync(join(ROOT, 'scripts/size-budgets.json'), 'utf8')
);
const BUDGETS: Budget[] = BUDGET_FILE.budgets;
const MODULES: ModuleBudget[] = BUDGET_FILE.modules ?? [];

/* The file an export condition points a bundler at, preferring ESM. */
function exportTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value === null || typeof value !== 'object') return undefined;
  const conditions = value as Record<string, unknown>;
  for (const key of ['import', 'module', 'browser', 'default']) {
    const target = exportTarget(conditions[key]);
    if (target) return target;
  }
  return undefined;
}

/* A pattern export, `./text/faces/*` -> `./dist/text/faces/*.js`, as one
   entry per built file it matches. Nothing built yet gives the pattern
   itself, which the caller reports as missing. */
function expandPattern(
  pkg: Workspace,
  entry: string,
  file: string
): [string, string | undefined][] {
  const dir = dirname(file);
  const [before = '', after = ''] = file.slice(dir.length + 1).split('*');
  const folder = join(pkg.dir, dir);
  const matches = existsSync(folder)
    ? readdirSync(folder)
        .filter(
          name =>
            name.startsWith(before) &&
            name.endsWith(after) &&
            name.length > before.length + after.length
        )
        .sort()
    : [];
  if (matches.length === 0) return [[entry, file]];
  return matches.map(name => {
    const part = name.slice(before.length, name.length - after.length);
    return [entry.replace('*', part), `${dir}/${name}`];
  });
}

/* Every entry a consumer can import, as [import specifier, file]. */
function entries(pkg: Workspace): [string, string | undefined][] {
  const name = pkg.manifest.name ?? pkg.path;
  const exportsField = pkg.manifest.exports;
  if (exportsField === undefined) {
    return [[name, pkg.manifest.module ?? pkg.manifest.main]];
  }
  const isMap =
    typeof exportsField === 'object' &&
    exportsField !== null &&
    Object.keys(exportsField).every(key => key.startsWith('.'));
  const map = (isMap ? exportsField : { '.': exportsField }) as Record<
    string,
    unknown
  >;
  return Object.entries(map)
    .filter(([key]) => key !== './package.json')
    .flatMap(([key, value]): [string, string | undefined][] => {
      const entry = key === '.' ? name : `${name}/${key.slice(2)}`;
      const file = exportTarget(value);
      return file?.includes('*') && entry.includes('*')
        ? expandPattern(pkg, entry, file)
        : [[entry, file]];
    });
}

async function bundle(
  file: string,
  external: string[],
  target: 'browser' | 'node'
): Promise<{ code: Uint8Array; inputs: string[] }> {
  const result = await Bun.build({
    entrypoints: [file],
    minify: true,
    target,
    external,
    metafile: true,
    throw: false,
  });
  if (!result.success) {
    throw new Error(result.logs.map(log => log.message).join('\n'));
  }
  const output = result.outputs.find(o => o.kind === 'entry-point');
  const inputs = Object.keys(result.metafile?.inputs ?? {}).map(input =>
    resolve(input)
  );
  return {
    code: new Uint8Array(output ? await output.arrayBuffer() : []),
    inputs,
  };
}

async function measure(
  pkg: Workspace,
  entry: string,
  file: string | undefined,
  budget: Budget | undefined
): Promise<Row> {
  const row: Row = {
    entry,
    minified: 0,
    gzipped: 0,
    note: '',
    budget,
    status: '-',
    inputs: [],
  };
  if (file === undefined) {
    row.note = 'no file to measure';
    row.status = budget ? 'error' : '-';
    return row;
  }
  const path = join(pkg.dir, file);
  if (file.includes('*')) {
    row.note = `nothing built matches ${relative(ROOT, path)}: run \`bun run build\` first`;
    row.status = 'error';
    return row;
  }
  if (!existsSync(path)) {
    row.note = `missing ${relative(ROOT, path)}: run \`bun run build\` first`;
    row.status = 'error';
    return row;
  }
  let code: Uint8Array;
  if (/\.[cm]?js$/.test(path)) {
    const peers = Object.keys(pkg.manifest.peerDependencies ?? {});
    const external = [
      ...peers.flatMap(peer => [peer, `${peer}/*`]),
      ...(budget?.external ?? []).flatMap(dep => [dep, `${dep}/*`]),
    ];
    try {
      ({ code, inputs: row.inputs } = await bundle(path, external, 'browser'));
    } catch {
      try {
        ({ code, inputs: row.inputs } = await bundle(path, external, 'node'));
        row.note = 'bundled for Node';
      } catch (error) {
        row.note = `cannot be bundled: ${(error as Error).message}`;
        row.status = 'error';
        return row;
      }
    }
  } else {
    code = new Uint8Array(readFileSync(path));
    row.note = 'not JavaScript, gzipped as is';
  }
  row.minified = code.byteLength;
  row.gzipped = code.byteLength ? gzipSync(code, { level: 9 }).byteLength : 0;
  judge(row);
  if (budget?.external?.length) {
    row.note = [row.note, `without ${budget.external.join(', ')}`]
      .filter(Boolean)
      .join('; ');
  }
  return row;
}

function judge(row: Row): void {
  const budget = row.budget;
  if (!budget) return;
  if (row.gzipped > budget.limitKb * 1024) row.status = 'over';
  else if (budget.warnKb && row.gzipped > budget.warnKb * 1024) {
    row.status = 'warn';
  } else row.status = 'ok';
}

/* A self-contained module without an entry point of its own, bundled from
   its folder's index.ts. Undefined when the folder does not exist yet. */
async function measureModule(rule: ModuleBudget): Promise<Row | undefined> {
  const folder = join(ROOT, rule.folder);
  if (!existsSync(folder)) return undefined;
  const row: Row = {
    entry: `module ${rule.module}`,
    minified: 0,
    gzipped: 0,
    note: `from ${rule.folder}/index.ts`,
    budget: rule,
    status: '-',
    inputs: [],
  };
  const index = join(folder, 'index.ts');
  if (!existsSync(index)) {
    row.note = `${rule.folder} has no index.ts to measure`;
    row.status = 'error';
    return row;
  }
  try {
    const { code, inputs } = await bundle(index, [], 'browser');
    row.inputs = inputs;
    row.minified = code.byteLength;
    row.gzipped = code.byteLength ? gzipSync(code, { level: 9 }).byteLength : 0;
  } catch (error) {
    row.note = `cannot be bundled: ${(error as Error).message}`;
    row.status = 'error';
    return row;
  }
  judge(row);
  return row;
}

/* `@drawsmith/core/text/faces/*` as a RegExp over entry names; `*` stands
   for one path segment. */
function entryPattern(pattern: string): RegExp {
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = pattern.split('*').map(literal);
  return new RegExp(`^${parts.join('[^/]+')}$`);
}

function kB(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

function printTable(rows: Row[]): void {
  const table = rows.map(row => [
    row.entry,
    row.status === 'error' ? '' : kB(row.minified),
    row.status === 'error' ? '' : kB(row.gzipped),
    row.budget
      ? `${row.budget.limitKb} kB${row.budget.warnKb ? ` (target ${row.budget.warnKb})` : ''}`
      : 'none',
    row.status,
    row.note,
  ]);
  const header = ['entry', 'minified', 'gzipped', 'budget', 'status', 'note'];
  const widths = header.map((title, column) =>
    Math.max(title.length, ...table.map(cells => cells[column]?.length ?? 0))
  );
  const line = (cells: string[]) =>
    cells
      .map((cell, column) =>
        column === 1 || column === 2
          ? cell.padStart(widths[column] ?? 0)
          : cell.padEnd(widths[column] ?? 0)
      )
      .join('  ')
      .trimEnd();
  console.log(line(header));
  console.log(line(widths.map(width => '-'.repeat(width))));
  for (const cells of table) console.log(line(cells));
}

async function main(): Promise<number> {
  const rows: Row[] = [];
  const used = new Set<string>();
  for (const pkg of listPackages(ROOT)) {
    for (const [entry, file] of entries(pkg)) {
      const budget = BUDGETS.find(b => b.entry === entry);
      if (budget) used.add(entry);
      rows.push(await measure(pkg, entry, file, budget));
    }
  }
  const absent: ModuleBudget[] = [];
  for (const rule of MODULES) {
    const row = await measureModule(rule);
    if (row) rows.push(row);
    else absent.push(rule);
  }
  console.log(
    'Gzipped size of what a consumer loads from each entry ' +
      '(minified browser bundle, dependencies bundled, peers external).\n'
  );
  printTable(rows);
  if (absent.length > 0) console.log('');
  for (const rule of absent) {
    console.log(
      `module ${rule.module}: ${rule.folder} does not exist yet; its ` +
        `${rule.limitKb} kB budget applies once it does.`
    );
  }

  const problems: string[] = [];
  for (const budget of BUDGETS) {
    if (!used.has(budget.entry)) {
      problems.push(
        `${budget.entry}: has a budget but no such entry exists. ` +
          'Fix size-budgets.json if the package or export was renamed.'
      );
    }
  }
  for (const row of rows) {
    if (row.status === 'over' && row.budget) {
      problems.push(
        `${row.entry}: ${kB(row.gzipped)} gzipped is over its ` +
          `${row.budget.limitKb} kB budget (${row.budget.source}).`
      );
    }
    if (row.status === 'error') problems.push(`${row.entry}: ${row.note}`);
  }
  for (const budget of BUDGETS) {
    const row = rows.find(r => r.entry === budget.entry);
    const patterns = [
      ...(budget.mustNotLoad ?? []).map(pattern => ({ pattern, own: false })),
      ...(budget.mustNotLoadOwn ?? []).map(pattern => ({ pattern, own: true })),
    ];
    for (const { pattern, own } of patterns) {
      const match = entryPattern(pattern);
      const banned = new Map<string, string>();
      const matched = rows.filter(
        other => other !== row && match.test(other.entry)
      );
      for (const other of matched) {
        /* The first entry that loads a file names it: the narrowest one
           (`faces/400` before `faces/default`), as entries sort by name. */
        for (const input of other.inputs) {
          if (!banned.has(input)) banned.set(input, other.entry);
        }
      }
      if (budget.mayLoadCommon && matched.length > 1) {
        for (const input of [...banned.keys()]) {
          if (matched.every(other => other.inputs.includes(input)))
            banned.delete(input);
        }
      }
      if (own) {
        for (const input of [...banned.keys()]) {
          if (/[\\/]dist[\\/]shared[\\/]/.test(input)) banned.delete(input);
        }
      }
      for (const input of row?.inputs ?? []) {
        const owner = banned.get(input);
        if (owner) {
          problems.push(
            `${budget.entry}: loads ${relative(ROOT, input)}, which ` +
              `${owner} loads too; nothing behind ${pattern} may load ` +
              `from it (${budget.source}).`
          );
        }
      }
    }
    for (const name of budget.mustNotBundle ?? []) {
      const marker = `/node_modules/${name}/`;
      const found = (row?.inputs ?? []).find(input => input.includes(marker));
      if (found) {
        problems.push(
          `${budget.entry}: bundles ${name} (${relative(ROOT, found)}), ` +
            `which must stay out of this entry (${budget.source}).`
        );
      }
    }
  }
  for (const row of rows) {
    if (row.status === 'warn' && row.budget) {
      console.warn(
        `\nWarning: ${row.entry} is ${kB(row.gzipped)}, above its ` +
          `${row.budget.warnKb} kB target (budget ${row.budget.limitKb} kB).`
      );
    }
  }
  if (problems.length > 0) {
    console.error(`\nSize check failed:\n- ${problems.join('\n- ')}`);
    if (rows.some(row => row.status === 'over')) {
      console.error(
        '\nShrink the entry, or, if the growth is worth it, change the budget ' +
          'in scripts/size-budgets.json and say why in the commit.'
      );
    }
    return 1;
  }
  console.log(`\nSize check passed: ${rows.length} entries measured.`);
  return 0;
}

process.exit(await main());
