/* `render --marks <file>`: a JSON object of marks by element id, read and
   checked before anything is drawn. */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Marks } from '@drawsmith/core/svg';
import { UsageError } from './args';

/** One to eight words of letters, digits and hyphens: what a mark is. */
const MARK = /^[A-Za-z0-9-]{1,32}(?: [A-Za-z0-9-]{1,32}){0,7}$/;

/**
 * The marks a file holds, such as `{"build": "running", "link:2":
 * "flowing"}`; none without a file. A file that cannot be read, is not
 * JSON, does not hold an object, or holds a value that is not a mark is a
 * usage mistake (exit code 2).
 */
export async function readMarks(
  given: string | undefined,
  cwd: string
): Promise<Marks | undefined> {
  if (given === undefined) return undefined;
  let text: string;
  try {
    text = await readFile(resolve(cwd, given), 'utf8');
  } catch {
    throw new UsageError(`Cannot read the marks ${given}.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UsageError(`The marks ${given} are not valid JSON.`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new UsageError(
      `The marks ${given} must be a JSON object of marks by element id, such as {"build": "running"}.`
    );
  for (const [id, mark] of Object.entries(value))
    if (typeof mark !== 'string' || !MARK.test(mark))
      throw new UsageError(
        `The mark of "${id}" in ${given} is not one to eight words of letters, digits and hyphens.`
      );
  return value as Marks;
}
