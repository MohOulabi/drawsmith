/* `--pack <module>`: a module whose default export, or `pack` export, is
   a pack: the host's shapes, layouts, kinds, rules and icons, read before any
   input is. The module is imported, so it runs with the rights of whoever
   runs the command. */

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pack } from '@drawsmith/core/svg';
import { UsageError } from './args';

const LISTS = ['shapes', 'layouts', 'kinds', 'rules', 'commands'] as const;

function isPack(value: unknown): value is Pack {
  if (typeof value !== 'object' || value === null) return false;
  const pack = value as Record<string, unknown>;
  const icons = pack.icons as { has?: unknown; get?: unknown } | undefined;
  return (
    [...LISTS, 'icons'].some(key => pack[key] !== undefined) &&
    LISTS.every(key => pack[key] === undefined || Array.isArray(pack[key])) &&
    (icons === undefined ||
      (typeof icons?.has === 'function' && typeof icons.get === 'function'))
  );
}

/**
 * The packs the modules export, each as its default export or as `pack`,
 * in the order given. A module that cannot be loaded, or that exports no
 * pack, is a usage mistake (exit code 2).
 */
export async function readPacks(
  given: readonly string[],
  cwd: string
): Promise<Pack[]> {
  const packs: Pack[] = [];
  for (const path of given) {
    let mod: Record<string, unknown>;
    try {
      mod = await import(pathToFileURL(resolve(cwd, path)).href);
    } catch (error) {
      throw new UsageError(
        `Cannot load the pack ${path}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    const pack = isPack(mod.default) ? mod.default : mod.pack;
    if (!isPack(pack))
      throw new UsageError(
        `The module ${path} exports no pack: export an object with any of shapes, layouts, kinds, rules, commands and icons, as its default or as pack.`
      );
    packs.push(pack);
  }
  return packs;
}
