// @vitest-environment happy-dom
import * as dom from '@drawsmith/dom/edit';
import * as room from '@drawsmith/dom/make-room';
import { describe, expect, it } from 'vitest';
import * as edit from './edit';

/* The editing entry names what it passes on from @drawsmith/dom/edit one
   value at a time, so a name added there is not passed on until it is
   added here too. This holds the list complete. */

/** Left out on purpose, each with its reason. */
const LEFT_OUT: Record<string, string> = {
  createEditor:
    'in React the canvas starts the session; a page with no framework ' +
    'imports it from @drawsmith/dom/edit, so there is one place to get it',
};

/** The session's working parts, exported there for this package's hooks
 *  and canvas and tagged @internal: not for hosts, so not passed on. */
const WORKING_PARTS: string[] = [
  'boxesBox',
  'copyFragment',
  'drawnBoxes',
  'endFields',
  'endSetting',
  'leavingFragment',
  'pointsBox',
  'withDrawnBoxes',
];

describe('the editing entry', () => {
  it('passes on every public value of the session’s package', () => {
    const here = edit as Record<string, unknown>;
    const missing = Object.keys(dom).filter(
      name =>
        !(name in LEFT_OUT) &&
        !WORKING_PARTS.includes(name) &&
        here[name] !== (dom as Record<string, unknown>)[name]
    );
    expect(missing).toEqual([]);
  });

  it('passes on the extension that makes room below a node that grew', () => {
    expect(edit.makeRoom).toBe(room.makeRoom);
  });

  it('passes on nothing it leaves out on purpose', () => {
    const kept = [...Object.keys(LEFT_OUT), ...WORKING_PARTS].filter(
      name => name in edit
    );
    expect(kept).toEqual([]);
  });

  it('lists only names the session’s package has', () => {
    const gone = [...Object.keys(LEFT_OUT), ...WORKING_PARTS].filter(
      name => !(name in dom)
    );
    expect(gone).toEqual([]);
  });
});
