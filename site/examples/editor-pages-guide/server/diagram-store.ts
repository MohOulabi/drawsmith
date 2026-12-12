import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { coerceFile, type DiagramFile } from '@drawsmith/core/file';
import orderPages from '../src/order-pages.json';

const FOLDER = join(process.cwd(), '.data');
const FILE = join(FOLDER, 'diagram.json');

export async function readDiagram(): Promise<DiagramFile> {
  try {
    // [!mark read:1] [!note A diagram saved before pages comes back as a file of one page.]
    return coerceFile(JSON.parse(await readFile(FILE, 'utf8'))).file;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return coerceFile(orderPages).file;
    }
    throw error;
  }
}

export async function writeDiagram(file: DiagramFile): Promise<void> {
  await mkdir(FOLDER, { recursive: true });
  await writeFile(FILE, JSON.stringify(file, null, 2));
}
