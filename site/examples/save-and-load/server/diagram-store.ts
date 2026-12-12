import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import orderFlow from '../src/order-flow.json';

const FOLDER = join(process.cwd(), '.data', 'diagrams');

// [!note An id becomes a file name here, so only plain ids are let through.]
const ID = /^[a-z0-9-]{1,64}$/;

/** Whether an id is one this store can keep. */
export function isDiagramId(id: string): boolean {
  return ID.test(id);
}

// [!mark list:9] [!note Keep these three functions and what they take, and the code that calls them stays as it is.]
export async function listDiagrams(): Promise<string[]> {
  try {
    const files = await readdir(FOLDER);
    const ids = files.filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
    return ids.length > 0 ? ids : ['order-flow'];
  } catch {
    return ['order-flow'];
  }
}

// [!mark read:9]
export async function readDiagram(id: string): Promise<DiagramDoc | null> {
  if (!isDiagramId(id)) return null;
  try {
    return coerceDoc(JSON.parse(await readFile(fileOf(id), 'utf8'))).doc;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    // [!note Nothing saved yet. The first diagram starts as the order flow, and any other id is new and empty.]
    return id === 'order-flow' ? coerceDoc(orderFlow).doc : coerceDoc({}).doc;
  }
}

export async function writeDiagram(id: string, doc: DiagramDoc): Promise<void> {
  await mkdir(FOLDER, { recursive: true });
  await writeFile(fileOf(id), JSON.stringify(doc, null, 2));
}

function fileOf(id: string): string {
  return join(FOLDER, `${id}.json`);
}
