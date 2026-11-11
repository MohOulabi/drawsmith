// Label loading for the checks, ported from the text spike's harness. Takes
// files or directories (recursively) and understands:
//   .txt            one label per line, "\n" inside a line is a line break,
//                   lines starting with "#" are comments
//   .json           every string in a text field of a version 1 document:
//                   label (nodes, edges, groups, fragment branches),
//                   fromLabel, toLabel, compartments, stereotype, name, guard
//   .mmd .mermaid   node text in [] () {} (( )) [[ ]] [( )], edge text in
//                   |..| and "-- text -->", subgraph titles, quoted strings;
//                   %% comments skipped
// Everything else is ignored. Labels are de-duplicated, first order kept.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const KEYS = new Set([
  'label',
  'fromLabel',
  'toLabel',
  'compartments',
  'stereotype',
  'name',
  'guard',
]);

export const CORPUS: string = join(
  import.meta.dir,
  '..',
  '..',
  '..',
  '..',
  '..',
  'corpus'
);

function collect(node: unknown, key = ''): string[] {
  const out: string[] = [];
  if (typeof node === 'string') {
    if (KEYS.has(key) && node.trim()) out.push(node);
  } else if (Array.isArray(node)) {
    for (const v of node) out.push(...collect(v, key));
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) out.push(...collect(v, k));
  }
  return out;
}

const MERMAID =
  /\(\(([^()]+)\)\)|\[\[([^\]]+)\]\]|\[\(([^)]+)\)\]|\(\[([^\]]+)\]\)|\[([^\]]+)\]|\(([^()]+)\)|\{([^{}]+)\}|\|([^|]+)\||--\s+([^->]+?)\s+-->|-\.\s+([^.]+?)\s+\.->|:\s+(.+)$/g;

function fromMermaid(src: string): string[] {
  const out: string[] = [];
  for (let line of src.split('\n')) {
    line = line.replace(/%%.*$/, '').trim();
    if (!line) continue;
    const sub = /^subgraph\s+\S+\s*\[(.+?)\]\s*$|^subgraph\s+(.+)$/.exec(line);
    if (sub) {
      out.push((sub[1] ?? sub[2] ?? '').replace(/^"|"$/g, ''));
      continue;
    }
    for (const m of line.matchAll(MERMAID)) {
      const t = m.slice(1).find(x => x !== undefined);
      if (t)
        out.push(
          t
            .replace(/^"|"$/g, '')
            .replace(/<br\s*\/?>/g, '\n')
            .trim()
        );
    }
  }
  return out.filter(Boolean);
}

function fromFile(path: string): string[] {
  const ext = extname(path).toLowerCase();
  if (ext === '.txt')
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter(l => l.trim() && !l.startsWith('#'))
      .map(l => l.replace(/\\(\\|n)/g, (_, c) => (c === 'n' ? '\n' : '\\')));
  if (ext === '.json') {
    try {
      return collect(JSON.parse(readFileSync(path, 'utf8')));
    } catch {
      return [];
    }
  }
  if (ext === '.mmd' || ext === '.mermaid')
    return fromMermaid(readFileSync(path, 'utf8'));
  return [];
}

function walk(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path)
    .sort()
    .flatMap(name => walk(join(path, name)));
}

/** Every label in the given files or directories; the corpus by default.
 *  The manifest is skipped: it describes the files, it is not a diagram. */
export function loadLabels(paths: string[] = [CORPUS]): string[] {
  const seen = new Set<string>();
  for (const p of paths)
    for (const f of walk(p))
      if (!f.endsWith('manifest.json'))
        for (const l of fromFile(f)) seen.add(l);
  return [...seen];
}
