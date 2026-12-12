/* `render --theme <file>`: a JSON file of theme overrides, read and checked
   before anything is drawn. */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Theme } from '@drawsmith/core/theme';
import { UsageError } from './args';

/**
 * The theme a file of overrides makes, as `createTheme` reads them; none
 * without a file. A file that cannot be read, is not JSON or does not hold
 * a JSON object is a usage mistake (exit code 2).
 */
export async function readTheme(
  given: string | undefined,
  cwd: string
): Promise<Theme | undefined> {
  if (given === undefined) return undefined;
  let text: string;
  try {
    text = await readFile(resolve(cwd, given), 'utf8');
  } catch {
    throw new UsageError(`Cannot read the theme ${given}.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UsageError(`The theme ${given} is not valid JSON.`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new UsageError(
      `The theme ${given} must hold a JSON object of theme overrides, such as {"node": {"fontSize": 16}}.`
    );
  const { createTheme } = await import('@drawsmith/core/theme');
  return createTheme(value);
}
