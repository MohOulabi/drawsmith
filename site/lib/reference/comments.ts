import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** The doc comment written just above the first line of a source file of
 *  the repository that holds `marker`, on one line. */
export function commentAbove(file: string, marker: string): string {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const at = text.indexOf(marker);
  if (at < 0) throw new Error(`no line of ${file} holds ${marker}`);
  const end = text.lastIndexOf('*/', at);
  const start = text.lastIndexOf('/**', end);
  if (start < 0 || end < 0) return '';
  return text
    .slice(start + 3, end)
    .split('\n')
    .map(l => l.replace(/^\s*\*\s?/, ''))
    .join(' ')
    .trim();
}
