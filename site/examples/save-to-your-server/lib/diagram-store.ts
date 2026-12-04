import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import orderFlow from '../app/order-flow.json';

const FILE = join(process.cwd(), '.data', 'order-flow.json');

// [!mark read:10] [!note Keep these two functions and what they take, and the pages and the route stay as they are.]
export async function readDiagram(): Promise<DiagramDoc> {
  try {
    return coerceDoc(JSON.parse(await readFile(FILE, 'utf8'))).doc;
  } catch (error) {
    // [!note Nothing saved yet, so the editor opens the order flow you started with.]
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return coerceDoc(orderFlow).doc;
    }
    // [!note A broken file stops the page instead of being saved over.]
    throw error;
  }
}

// [!mark write:4]
export async function writeDiagram(doc: DiagramDoc): Promise<void> {
  await mkdir(join(process.cwd(), '.data'), { recursive: true });
  await writeFile(FILE, JSON.stringify(doc, null, 2));
}
