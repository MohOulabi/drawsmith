import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** One stable code and what it means, in the words of the comment the
 *  code carries where it is declared. */
export interface CodeEntry {
  code: string;
  about: string;
}

/** One list of codes the reference page shows. */
export interface CodeList {
  /** The id its section and rows take. */
  id: string;
  title: string;
  /** Who gives these codes, in a sentence. */
  from: string;
  /** Where the list is declared, under `packages/core/src`. */
  file: string;
  /** The name of the exported array there. */
  name: string;
}

/** The lists of stable codes a reader, a writer, layout or a check can
 *  give, in the order the page shows them. */
export const CODE_LISTS: readonly CodeList[] = [
  {
    id: 'mermaid-parse',
    title: 'Reading Mermaid: the parser',
    from: 'fromMermaid and loadMermaid, for what the text itself holds, each with a line and column.',
    file: 'mermaid-parser/types.ts',
    name: 'PARSE_WARNING_CODES',
  },
  {
    id: 'mermaid-import',
    title: 'Reading Mermaid: what the document cannot hold',
    from: 'fromMermaid and loadMermaid, after the parser, each with a line and column. The array MERMAID_WARNING_CODES in @drawsmith/core/mermaid holds these and the parser codes above.',
    file: 'mermaid/warnings.ts',
    name: 'ADAPTER_WARNING_CODES',
  },
  {
    id: 'mermaid-write',
    title: 'Writing Mermaid',
    from: 'toMermaid, each naming the element it is about. The array is MERMAID_WRITE_WARNING_CODES in @drawsmith/core/mermaid/write.',
    file: 'mermaid/write/common.ts',
    name: 'MERMAID_WRITE_WARNING_CODES',
  },
  {
    id: 'plantuml',
    title: 'Reading PlantUML',
    from: 'fromPlantUML and loadPlantUML, each with a line and column. The array is PLANTUML_WARNING_CODES in @drawsmith/core/plantuml.',
    file: 'plantuml/warnings.ts',
    name: 'PLANTUML_WARNING_CODES',
  },
  {
    id: 'drawio',
    title: 'Reading draw.io files',
    from: 'fromDrawio, each naming the cell it is about. The array is DRAWIO_WARNING_CODES in @drawsmith/core/drawio.',
    file: 'drawio/warnings.ts',
    name: 'DRAWIO_WARNING_CODES',
  },
  {
    id: 'drawio-write',
    title: 'Writing draw.io files',
    from: 'toDrawio, each naming the element it is about. The array is DRAWIO_WRITE_WARNING_CODES in @drawsmith/core/drawio/write.',
    file: 'drawio/write/warnings.ts',
    name: 'DRAWIO_WRITE_WARNING_CODES',
  },
  {
    id: 'layout',
    title: 'Layout and sizing',
    from: 'layoutDoc and measure, as notes, which renderDiagram, the viewer and the command line pass on as warnings. The array is LAYOUT_CODES in @drawsmith/core/layout.',
    file: 'layout/notes.ts',
    name: 'LAYOUT_CODES',
  },
  {
    id: 'coerce',
    title: 'What coerceDoc repaired',
    from: 'coerceDoc, each with the path in the document. The array is COERCE_CODES in @drawsmith/core.',
    file: 'coerce/notes.ts',
    name: 'COERCE_CODES',
  },
  {
    id: 'validate',
    title: 'Strict validation',
    from: 'validateDoc and drawsmith check, each with the path in the document. The array is ISSUE_CODES in @drawsmith/core/validate.',
    file: 'schema/issues.ts',
    name: 'ISSUE_CODES',
  },
  {
    id: 'ops',
    title: 'Ops a store refused',
    from: 'applyOps and the store, when an op cannot be applied. The array is OP_CODES in @drawsmith/core/edit.',
    file: 'ops/result.ts',
    name: 'OP_CODES',
  },
];

/**
 * The codes of an array declared in a source file of the engine, each with
 * the doc comment written above it, in the array's order. A code with no
 * comment of its own is listed with none, so a code added to the array is
 * never missing from the page.
 */
export function readCodes(list: CodeList): CodeEntry[] {
  const text = readFileSync(join(ROOT, 'packages/core/src', list.file), 'utf8');
  const start = text.indexOf(`export const ${list.name}`);
  if (start < 0) throw new Error(`${list.file} declares no ${list.name}`);
  const open = text.indexOf('[', start);
  const close = text.indexOf('] as const', open);
  const body = text.slice(open + 1, close < 0 ? undefined : close);
  const out: CodeEntry[] = [];
  let about = '';
  const token = /\/\*\*([\s\S]*?)\*\/|'([a-z0-9-]+)'/g;
  for (const m of body.matchAll(token)) {
    if (m[1] !== undefined) {
      about = m[1]
        .split('\n')
        .map(l => l.replace(/^\s*\*\s?/, ''))
        .join(' ')
        .trim();
      continue;
    }
    if (m[2]) out.push({ code: m[2], about });
    about = '';
  }
  return out;
}
