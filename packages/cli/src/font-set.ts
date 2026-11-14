/* `--font-set <module>`: a module whose default export, or `fontSet`
   export, is a font set made with `createFontSet`, read before anything
   is drawn. */

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FontSet } from '@drawsmith/core/font-set';
import { UsageError } from './args';

function isFontSet(value: unknown): value is FontSet {
  const set = value as Partial<FontSet> | null;
  return (
    typeof set === 'object' &&
    set !== null &&
    Array.isArray(set.families) &&
    typeof set.keys === 'object' &&
    set.keys !== null &&
    typeof set.id === 'string'
  );
}

/**
 * The font set a module exports, as its default export or as `fontSet`;
 * none without a module. A module that cannot be loaded, or that exports
 * no font set, is a usage mistake (exit code 2).
 */
export async function readFontSet(
  given: string | undefined,
  cwd: string
): Promise<FontSet | undefined> {
  if (given === undefined) return undefined;
  let mod: Record<string, unknown>;
  try {
    mod = await import(pathToFileURL(resolve(cwd, given)).href);
  } catch (error) {
    throw new UsageError(
      `Cannot load the font set ${given}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const set = isFontSet(mod.default) ? mod.default : mod.fontSet;
  if (!isFontSet(set))
    throw new UsageError(
      `The module ${given} exports no font set: export one made with createFontSet from @drawsmith/core/font-set, as its default or as fontSet.`
    );
  return set;
}
