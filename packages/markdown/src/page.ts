// One page's blocks drawn together: each block is drawn (all at once, from
// the cache when they can be), then, in page order, given its ids, reported
// to `onDiagram`, and turned into a figure or a reason it was not drawn.

import type { RenderResult } from '@drawsmith/core/render';
import type { Element } from 'hast';
import type { Position } from 'unist';
import {
  type Block,
  drawBlock,
  figureOf,
  PageIds,
  reasonOf,
  type Settings,
} from './draw';

/** The parts of a vfile the plugins use, so they need no unified types. */
export interface FileLike {
  path?: string;
  message?(reason: string, options?: MessageOptions): unknown;
  fail?(reason: string, options?: MessageOptions): never;
}

/** What a message on a file says besides its reason. */
export interface MessageOptions {
  place?: Position | null;
  source?: string | null;
  ruleId?: string | null;
}

/** A block found on a page, with where it is. */
export interface Found {
  block: Block;
  /** The position of the block in its file, for messages. */
  place?: Position | undefined;
}

/** What becomes of a block: its figure, or the result that says why not. */
export type Outcome =
  | { figure: Element }
  | { failed: Exclude<RenderResult, { status: 'ok' }> };

export async function drawPage(
  found: readonly Found[],
  settings: Settings,
  file: FileLike | undefined
): Promise<Outcome[]> {
  const drawn = await Promise.all(found.map(f => drawBlock(f.block, settings)));
  const ids = new PageIds();
  return drawn.map((d, i): Outcome => {
    const { block, place } = found[i] as Found;
    settings.options.onDiagram?.({
      status: d.result.status,
      language: block.language,
      source: block.source,
      ...(block.fence.title ? { title: block.fence.title } : {}),
      result: d.result,
      cached: d.cached,
      ...(file?.path ? { path: file.path } : {}),
    });
    let result = d.result;
    if (result.status === 'ok')
      try {
        return {
          figure: figureOf(result.svg, d.prefix, ids.take(d.prefix), settings),
        };
      } catch (error) {
        result = {
          status: 'invalid',
          reason: error instanceof Error ? error.message : String(error),
          warnings: result.warnings,
        };
      }
    const reason = reasonOf(result);
    const options = { place, source: 'drawsmith', ruleId: result.status };
    if (settings.failure === 'throw') {
      if (file?.fail) file.fail(reason, options);
      throw new Error(reason);
    }
    file?.message?.(reason, options);
    return { failed: result };
  });
}
