import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import orderFlow from '../src/workflow/order-flow.json';

const FILE = join(process.cwd(), '.data', 'workflow.json');

// [!mark read:9] [!note Keep these two functions and what they take, and the code that calls them stays as it is.]
export async function readWorkflow(): Promise<DiagramDoc> {
  try {
    return coerceDoc(JSON.parse(await readFile(FILE, 'utf8'))).doc;
  } catch (error) {
    // [!note Nothing saved yet, so the editor opens the order flow you started with.]
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return coerceDoc(orderFlow).doc;
    throw error;
  }
}

// [!mark write:4]
export async function writeWorkflow(doc: DiagramDoc): Promise<void> {
  await mkdir(join(process.cwd(), '.data'), { recursive: true });
  await writeFile(FILE, JSON.stringify(doc, null, 2));
}
