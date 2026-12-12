import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import orderFlow from '../src/order-flow.json';

const FOLDER = join(process.cwd(), '.data');
const FILE = join(FOLDER, 'order-flow.json');

// [!mark read:10] [!note Keep these two functions and what they take, and the code that calls them stays as it is.]
export async function readDiagram(): Promise<DiagramDoc> {
  try {
    return coerceDoc(JSON.parse(await readFile(FILE, 'utf8'))).doc;
  } catch (error) {
    // [!note Nothing saved yet, so the store holds the order flow you started with.]
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return coerceDoc(orderFlow).doc;
    }
    // [!note A broken file stops the read instead of being saved over.]
    throw error;
  }
}

// [!mark write:4]
export async function writeDiagram(doc: DiagramDoc): Promise<void> {
  await mkdir(FOLDER, { recursive: true });
  await writeFile(FILE, JSON.stringify(doc, null, 2));
}
