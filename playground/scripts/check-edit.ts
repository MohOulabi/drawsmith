// Builds the example once, serves it, and drives the editing page in a
// real, headless browser through the shared driver (Chrome by default,
// Playwright's WebKit build with `--engine webkit`), with real pointer and
// key events, running every file in scripts/edit in order: selecting (a
// node in a frame, the frame by its title), the selection rectangle,
// dragging with the edges following, snapping with its guide and without
// it while Cmd (Ctrl elsewhere) is held, Alt and a drag moving copies,
// resizing with a handle, turning a node by its rotate handle, undo and
// redo, Escape, the first layout of a Mermaid import, frame times at 200
// and 2,000 nodes with snapping on, two canvases on one page, a host's
// connection rule refusing and allowing lines, marks changed ten times a
// second on 200 nodes with nothing but the marks written, backdrops sent behind the lines, groups and frames,
// text elements and the text and pan tools with their keys, Space, typing
// in the cells of a table and a class box, a
// double click a host answers, mind maps, a board of stacks whose cards
// move when one grows, a mind map and a sequence diagram as regions of a
// free canvas, a sequence diagram edited by hand, a lifeline's tail and
// header sized by hand, swimlanes, a timeline,
// an org chart and a message's ends built on by hand, a flowchart that
// arrives as text while a person drags, renames and deletes in it, and axe
// in light and dark.
//
// A file that stops (a wait that gave up, or anything thrown) counts as
// one failure and the next file runs. Each file also runs alone, on a
// freshly loaded page: `bun scripts/edit/<file>.ts`. `--only a,b` runs the
// named files here, in order. `--share 2/3` runs the second third of the
// files that time no frames and `--share timed` those that do, each on a
// freshly loaded page, so the shares can run side by side and the timed
// files after them with nothing beside them.
//
// run-checks: shares
//
// Chrome is found at CHROME_PATH or the standard paths; without the engine
// asked for the check skips and says so. Screenshots go to the folder given
// with --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-edit.ts            (from playground)
//   bun scripts/check-edit.ts --engine webkit
//   bun scripts/check-edit.ts --shots /some/folder
//   bun scripts/check-edit.ts --only snap,resize
//   bun scripts/check-edit.ts --share timed

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { argument } from '@drawsmith/checks/command-line';
import * as backdrop from './edit/backdrop.ts';
import * as bends from './edit/bends.ts';
import * as byHand from './edit/by-hand.ts';
import * as canvases from './edit/canvases.ts';
import * as cells from './edit/cells.ts';
import * as connect from './edit/connect.ts';
import * as ends from './edit/ends.ts';
import * as feel from './edit/feel.ts';
import * as flow from './edit/flow.ts';
import * as frameBody from './edit/frame-body.ts';
import * as frames from './edit/frames.ts';
import * as groups from './edit/groups.ts';
import * as hands from './edit/hands.ts';
import * as host from './edit/host.ts';
import * as keys from './edit/keys.ts';
import * as label from './edit/label.ts';
import * as large from './edit/large.ts';
import * as layout from './edit/layout.ts';
import * as makeRoom from './edit/make-room.ts';
import * as mindmap from './edit/mindmap.ts';
import * as onMove from './edit/on-move.ts';
import * as onResize from './edit/on-resize.ts';
import * as overlays from './edit/overlays.ts';
import { type EditPart, runPart, startEditCheck } from './edit/page.ts';
import * as place from './edit/place.ts';
import * as plain from './edit/plain.ts';
import * as policy from './edit/policy.ts';
import * as regions from './edit/regions.ts';
import * as resize from './edit/resize.ts';
import * as resizeMany from './edit/resize-many.ts';
import * as richText from './edit/rich-text.ts';
import * as rotate from './edit/rotate.ts';
import * as routes from './edit/routes.ts';
import * as safari from './edit/safari.ts';
import * as select from './edit/select.ts';
import * as sequence from './edit/sequence.ts';
import * as sequenceFrames from './edit/sequence-frames.ts';
import * as sequenceFree from './edit/sequence-free.ts';
import * as sequenceMessages from './edit/sequence-messages.ts';
import * as sequenceParts from './edit/sequence-parts.ts';
import * as sequenceSeveral from './edit/sequence-several.ts';
import * as snap from './edit/snap.ts';
import * as stacks from './edit/stacks.ts';
import * as star from './edit/star.ts';
import * as stream from './edit/stream.ts';
import * as streamReact from './edit/stream-react.ts';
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
  ['rotate', rotate.run],
  ['keys', keys.run],
  ['timing', timing.run],
  ['connect', connect.run],
  ['feel', feel.run],
  ['overlays', overlays.run],
  ['plain', plain.run],
  ['text', text.run],
  ['rich-text', richText.run],
  ['cells', cells.run],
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
  ['on-move', onMove.run],
  ['on-resize', onResize.run],
  ['tools', tools.run],
  ['mindmap', mindmap.run],
  ['tree-bends', treeBends.run],
  ['frame-body', frameBody.run],
  ['stacks', stacks.run],
  ['regions', regions.run],
  ['sequence', sequence.run],
  ['sequence-free', sequenceFree.run],
  ['sequence-messages', sequenceMessages.run],
  ['sequence-parts', sequenceParts.run],
  ['sequence-several', sequenceSeveral.run],
  ['sequence-frames', sequenceFrames.run],
  ['by-hand', byHand.run],
  ['make-room', makeRoom.run],
  ['star', star.run],
  ['stream', stream.run],
  ['stream-react', streamReact.run],
];

/** Whether a file holds frame times, which a busy neighbour would
 *  stretch: it does when it uses the checks' frame timing. */
function timed(name: string): boolean {
  return readFileSync(
    join(import.meta.dir, 'edit', `${name}.ts`),
    'utf8'
  ).includes('@drawsmith/checks/timing');
}

/** The files of a share: `timed`, or `i/n` for the ith of n runs of the
 *  rest. */
function shareOf(share: string): string[] {
  const names = PARTS.map(([name]) => name);
  if (share === 'timed') return names.filter(timed);
  const [i, n] = share.split('/').map(Number);
  if (!i || !n || i > n) {
    console.log(`no such share: ${share}`);
    process.exit(2);
  }
  // Runs of neighbours, so a file keeps the files it follows.
  const rest = names.filter(name => !timed(name));
  return rest.filter((_, at) => Math.floor((at * n) / rest.length) === i - 1);
}

const share = argument('share');
const only = share ? shareOf(share) : argument('only')?.split(',');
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
