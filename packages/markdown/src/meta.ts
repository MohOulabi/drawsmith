// What a writer puts after the language on a fence's opening line:
//
//   ```mermaid title="Checkout flow" direction=LR
//   ```mermaid nodraw
//   ```drawsmith page=details
//
// The same `key="value"` and bare-word form that title and line-number
// options of code highlighters use, so the line reads the same to every
// plugin that looks at it. Words this plugin does not know are left alone.

import type { Direction } from '@drawsmith/core';

/** The fence options this plugin reads. */
export interface FenceOptions {
  /** The diagram's accessible name, from `title="..."`. */
  title?: string;
  /** The flow direction, from `direction=LR` (`TB`, `BT`, `LR` or `RL`). */
  direction?: Direction;
  /** For a block holding a file of pages, the page to draw, by its id or
   *  its name, from `page=details` or `page="Sign in"`. Without it the
   *  first page is drawn. */
  page?: string;
  /** `nodraw`: leave the block as code, to show the source on the page. */
  nodraw: boolean;
}

const TOKEN = /([A-Za-z][\w-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;
const DIRECTIONS: readonly string[] = ['TB', 'BT', 'LR', 'RL'];

/** Reads a fence's meta string; anything it does not know is ignored. */
export function parseMeta(meta: string | null | undefined): FenceOptions {
  const out: FenceOptions = { nodraw: false };
  if (!meta) return out;
  for (const match of meta.matchAll(TOKEN)) {
    const [, key = '', double, single, bare] = match;
    const value = double ?? single ?? bare;
    const name = key.toLowerCase();
    if (name === 'title' && value !== undefined) out.title = value;
    else if (name === 'page' && value !== undefined && value !== '')
      out.page = value;
    else if (name === 'direction' && value !== undefined) {
      const direction = value.toUpperCase();
      if (DIRECTIONS.includes(direction))
        out.direction = direction as Direction;
    } else if (name === 'nodraw' && (value === undefined || value === 'true'))
      out.nodraw = true;
  }
  return out;
}
