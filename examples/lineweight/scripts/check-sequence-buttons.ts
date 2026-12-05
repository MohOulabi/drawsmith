// Builds the gallery, serves it, and edits a sequence diagram in the
// complete editor on its editor page. A lifeline selected alone shows a
// plus button that adds an activation bar to it, and the first of the
// messages selected shows one that wraps them in a fragment. Each is
// named for a screen reader, is pressed by a click and is reached with
// Alt+F10 and Enter. On the page that turns the switch off
// (`?nosequencebuttons`) neither shows. Pictures go to --pictures.
//
//   bun scripts/check-sequence-buttons.ts            (from examples/lineweight)
//   bun scripts/check-sequence-buttons.ts --pictures /some/folder

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALT,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: sequence buttons check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ??
  mkdtempSync(join(tmpdir(), 'lineweight-sequence-buttons-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog(
  'lineweight sequence buttons check',
  async () => {
    await browser.close();
    server.stop();
  }
);
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;

/** Three lifelines and three messages. */
const CHECKOUT: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm1', from: 'a', to: 'b', label: 'Place order', variant: 'message' },
    { id: 'm2', from: 'b', to: 'c', label: 'Charge', variant: 'message' },
    { id: 'm3', from: 'c', to: 'b', label: 'Paid', variant: 'message' },
  ],
};

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

async function open(more = ''): Promise<void> {
  if (!(await page.load(`?sample=empty${more}`, 0)))
    throw new Error('the empty editor did not load');
  await evaluate(`${STORE}.load(${js(CHECKOUT)})`);
  await need(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) >= 3 && ${SESSION}.getStatus() === 'ok'`
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(500);
}

async function pick(...ids: string[]): Promise<void> {
  await page.select(...ids);
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(300);
}

async function click(at: Point): Promise<void> {
  await browser.mouse('move', at);
  await browser.mouse('down', at, { clickCount: 1 });
  await browser.mouse('up', at, { clickCount: 1 });
  await Bun.sleep(300);
}

/** A button drawn on the canvas: its name, word and centre on screen. */
type Button = { name: string; word: string; x: number; y: number };
const buttons = () =>
  evaluate<Button[]>(`(() => {
    const s = ${SESSION};
    const drawn = new Set([...document.querySelectorAll('[data-drawsmith-overlay=kindHandles]')]
      .map(g => g.getAttribute('data-drawsmith-handle')));
    return s.getOverlay().kindHandles
      .filter(h => h.type === 'run' && drawn.has(h.name))
      .map(h => ({ name: h.name, word: h.word, ...s.viewport.toClient(h.x, h.y) }));
  })()`);
const nodesOf = () =>
  evaluate<{ id: string; shape?: string; lifeline?: string }[]>(
    `${STORE}.getState().doc.nodes.map(n => ({ id: n.id, shape: n.shape, lifeline: n.lifeline }))`
  );

try {
  await open();
  await pick('b');
  let shown = await buttons();
  await picture('lifeline');
  const bar = shown.find(b => b.name === 'addActivation');
  check(
    'a lifeline selected alone shows a named button that adds a bar',
    shown.length === 1 && bar !== undefined && bar.word.length > 0,
    JSON.stringify(shown)
  );
  let before = (await nodesOf()).length;
  if (bar) await click(bar);
  let after = await nodesOf();
  check(
    'pressing it adds an activation bar on that lifeline',
    after.length === before + 1 &&
      after.some(n => n.lifeline === 'b' && n.shape !== 'lifeline'),
    JSON.stringify(after)
  );

  await pick('m1', 'm2');
  shown = await buttons();
  await picture('messages');
  const wrap = shown.find(b => b.name === 'wrap');
  check(
    'messages selected show one named button that wraps them',
    shown.length === 1 && wrap !== undefined && wrap.word.length > 0,
    JSON.stringify(shown)
  );
  before = (await nodesOf()).length;
  if (wrap) await click(wrap);
  after = await nodesOf();
  check(
    'pressing it draws a fragment round them',
    after.length === before + 1 && after.some(n => n.shape === 'fragment'),
    JSON.stringify(after)
  );

  // By keyboard: Alt+F10 from the canvas reaches the button.
  await open();
  await pick('c');
  await press(browser, KEYS.F10, ALT);
  await Bun.sleep(150);
  const focused = await evaluate<string | null>(
    `${SESSION}.getOverlay().kindHandles.find(h => h.focused)?.name ?? null`
  );
  before = (await nodesOf()).length;
  await press(browser, KEYS.Enter);
  await Bun.sleep(300);
  after = await nodesOf();
  check(
    'Alt+F10 reaches the button and Enter on it adds a bar',
    focused === 'addActivation' &&
      after.length === before + 1 &&
      after.some(n => n.lifeline === 'c' && n.shape !== 'lifeline'),
    `${focused} ${JSON.stringify(after)}`
  );

  // With the switch off neither button shows.
  await open('&nosequencebuttons');
  await pick('b');
  const offLifeline = await buttons();
  await pick('m1', 'm2');
  const offMessages = await buttons();
  await picture('off');
  check(
    'with the switch off no button shows by a lifeline or messages',
    offLifeline.length === 0 && offMessages.length === 0,
    `${JSON.stringify(offLifeline)} ${JSON.stringify(offMessages)}`
  );
  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
