import type { DiagramDoc } from '@drawsmith/core';
import { fromDrawio } from '@drawsmith/core/drawio';
import { loadMermaid } from '@drawsmith/core/mermaid/load';
import { loadPlantUML } from '@drawsmith/core/plantuml/load';

export type Format = 'Mermaid' | 'PlantUML' | 'draw.io';

/** One thing a reader or a writer could not carry, in words. */
export interface Said {
  code: string;
  message: string;
  where?: string;
}

export type Read =
  | { ok: true; from: Format; doc: DiagramDoc; warnings: Said[] }
  | { ok: false; from: Format; problem: string };

// [!mark format:6] [!note A draw.io file is XML, and PlantUML starts with an @start line. Anything else is tried as Mermaid.]
export function formatOf(text: string): Format {
  if (text.trimStart().startsWith('<')) return 'draw.io';
  if (/^\s*@start/m.test(text)) return 'PlantUML';
  return 'Mermaid';
}

export async function readDiagram(text: string): Promise<Read> {
  const from = formatOf(text);
  // [!mark drawio:12]
  if (from === 'draw.io') {
    const result = await fromDrawio(text);
    if (result.status !== 'ok')
      return { ok: false, from, problem: 'This is not a draw.io diagram.' };
    const warnings = result.warnings.map(w => ({
      code: w.code,
      message: w.message,
      ...(w.id ? { where: `cell ${w.id}` } : {}), // [!note A draw.io warning names the cell it is about.]
    }));
    return { ok: true, from, doc: result.doc, warnings };
  }
  // [!mark text:13] [!note Each loads the reader for the type in the text the first time it meets one.]
  const result =
    from === 'PlantUML' ? await loadPlantUML(text) : await loadMermaid(text);
  if (result.status === 'unsupported')
    return { ok: false, from, problem: `${result.type} is not read yet.` };
  if (result.status === 'empty')
    return { ok: false, from, problem: 'There is no diagram in this text.' };
  const warnings = result.warnings.map(w => ({
    code: w.code,
    message: w.message,
    where: `line ${w.line}`, // [!note Mermaid and PlantUML warnings carry the line they are about.]
  }));
  return { ok: true, from, doc: result.doc, warnings };
}
