// Diagrams from the repository's test corpus, read on the server when a
// page is built.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CORPUS = join(process.cwd(), '../../corpus/mermaid');

export function sample(path: string): string {
  return readFileSync(join(CORPUS, path), 'utf8');
}
