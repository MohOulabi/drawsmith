// Builds the example once, serves it, and drives the editing page in a
// real, headless browser through the shared driver (Chrome by default,
// Playwright's WebKit build with `--engine webkit`), with real pointer and
// key events, running every file in scripts/edit in order: selecting (a
// node in a frame, the frame by its title), the selection rectangle,
// dragging with the edges following, snapping with its guide and without
// it while Cmd (Ctrl elsewhere) is held, Alt and a drag moving copies,
// resizing with a handle, undo and redo, Escape, the first layout of a
// Mermaid import, frame times at 200 and 2,000 nodes with snapping on, two
// canvases on one page, a host's connection rule refusing and allowing
// lines, marks changed ten times a second on 200 nodes with nothing but
// the marks written, backdrops sent behind the lines, groups and frames,
// text elements and the text and pan tools with their keys, Space, a
// double click a host answers, mind maps, and axe in light and dark.
//
// A file that stops (a wait that gave up, or anything thrown) counts as
// one failure and the next file runs. Each file also runs alone, on a
// freshly loaded page: `bun scripts/edit/<file>.ts`. `--only a,b` runs the
// named files here, in order.
//
// Chrome is found at CHROME_PATH or the standard paths; without the engine
// asked for the check skips and says so. Screenshots go to the folder given
// with --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-edit.ts            (from examples/react-vite)
//   bun scripts/check-edit.ts --engine webkit
//   bun scripts/check-edit.ts --shots /some/folder
//   bun scripts/check-edit.ts --only snap,resize

import { argument } from '@drawsmith/checks/command-line';
import * as backdrop from './edit/backdrop.ts';
import * as bends from './edit/bends.ts';
import * as canvases from './edit/canvases.ts';
import * as connect from './edit/connect.ts';
import * as ends from './edit/ends.ts';
import * as flow from './edit/flow.ts';
import * as frames from './edit/frames.ts';
import * as groups from './edit/groups.ts';
import * as hands from './edit/hands.ts';
import * as host from './edit/host.ts';
import * as keys from './edit/keys.ts';
import * as label from './edit/label.ts';
import * as large from './edit/large.ts';
import * as layout from './edit/layout.ts';
import * as mindmap from './edit/mindmap.ts';
import { type EditPart, runPart, startEditCheck } from './edit/page.ts';
import * as place from './edit/place.ts';
import * as policy from './edit/policy.ts';
import * as resize from './edit/resize.ts';
import * as resizeMany from './edit/resize-many.ts';
import * as routes from './edit/routes.ts';
import * as safari from './edit/safari.ts';
import * as select from './edit/select.ts';
import * as snap from './edit/snap.ts';
import * as text from './edit/text.ts';
import * as timing from './edit/timing.ts';
import * as tools from './edit/tools.ts';
import * as touch from './edit/touch.ts';
import * as treeBends from './edit/tree-bends.ts';
import * as walk from './edit/walk.ts';

/** The files in the order they run: the first ones share the page the
 *  first loads, and each later one loads what it needs. */
const PARTS: readonly (readonly [string, EditPart])[] = [
  ['select', select.run],
  ['snap', snap.run],
  ['resize', resize.run],
  ['keys', keys.run],
  ['timing', timing.run],
  ['connect', connect.run],
  ['text', text.run],
  ['frames', frames.run],
  ['place', place.run],
  ['bends', bends.run],
  ['label', label.run],
  ['large', large.run],
  ['flow', flow.run],
  ['ends', ends.run],
  ['touch', touch.run],
  ['routes', routes.run],
  ['layout', layout.run],
  ['backdrop', backdrop.run],
  ['groups', groups.run],
  ['canvases', canvases.run],
  ['safari', safari.run],
  ['walk', walk.run],
  ['host', host.run],
  ['hands', hands.run],
  ['resize-many', resizeMany.run],
  ['policy', policy.run],
  ['tools', tools.run],
  ['mindmap', mindmap.run],
  ['tree-bends', treeBends.run],
];

const only = argument('only')?.split(',');
const unknown = only?.filter(name => !PARTS.some(([n]) => n === name)) ?? [];
if (unknown.length) {
  console.log(`no such part: ${unknown.join(', ')}`);
  process.exit(2);
}

const { page, finish } = await startEditCheck('check-edit.ts');
if (only) {
  await page.browser.goto(`${page.ORIGIN}/edit.html`);
  page.check('the editor is drawn', await page.ready());
  await page.evaluate('document.fonts.ready.then(() => true)');
  await page.settle();
}
for (const [name, part] of PARTS)
  if (!only || only.includes(name)) await runPart(page, name, part);
await finish();
