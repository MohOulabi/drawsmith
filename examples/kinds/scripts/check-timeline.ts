// Builds the example, serves it, and holds the timeline page: the kind
// written outside the library on a page with no framework. An event
// dragged to another turn shows the line and words of where it would
// land and moves there as one undo step; an arrow key moves it a turn;
// Enter adds one after it; the plus by the last event adds one; the tool
// bar, made from what the kind says of itself, runs its rows and its
// switch; and the kind's text follows the picture and is read back when
// it is typed. After each of them the picture is held to the document:
// the events drawn left to right in the document's order, a line between
// each two, milestones drawn as diamonds, and every event in view, so a
// timeline that grows is fitted again. Pictures go to --pictures.
//
//   bun scripts/check-timeline.ts                (from examples/kinds)
//   bun scripts/check-timeline.ts --engine webkit

import { KEYS } from '@drawsmith/checks/page-checks';
import { drawnOrder, kindPage, SESSION, STORE } from './kind-page.ts';

const PLUS =
  '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="plus"]';
const page = await kindPage('timeline');
const { browser, check, need, evaluate } = page;

const order = () =>
  evaluate<string>(`${STORE}.getState().doc.nodes.map(n => n.id).join()`);
const labels = () =>
  evaluate<string>(`${STORE}.getState().doc.nodes.map(n => n.label).join()`);
const text = () => evaluate<string>('window.editPage.text()');
const press = async (key: (typeof KEYS)[keyof typeof KEYS], mods = 0) => {
  await browser.key('down', key, mods);
  await browser.key('up', key, mods);
};
const select = async (id: string) => {
  await page.click(await page.nodeCentre(id));
  await need(`${STORE}.getState().selection.join() === ${JSON.stringify(id)}`);
};
const START = 'event:1,event:2,event:3,event:4,event:5';

const NODES = `[...document.querySelectorAll('#editor g[data-drawsmith-part=node][data-drawsmith-kind=node]')]`;
const LINES = `document.querySelectorAll('#editor g[data-drawsmith-part=edge][data-drawsmith-kind=edge]').length`;
/** Whether every event is drawn inside the editor's own box on screen. */
const IN_VIEW = `(() => {
  const view = document.querySelector('#editor').getBoundingClientRect();
  return ${NODES}.every(g => {
    const r = g.getBoundingClientRect();
    return r.left >= view.left - 1 && r.right <= view.right + 1 && r.top >= view.top - 1 && r.bottom <= view.bottom + 1;
  });
})()`;
/** Whether the picture shows the document as it stands. */
const SHOWN = `(() => {
  const d = ${STORE}.getState().doc;
  const diamonds = ${NODES}.filter(g => g.getAttribute('data-drawsmith-shape') === 'diamond' || g.querySelector('[data-drawsmith-shape=diamond]')).map(g => g.getAttribute('data-drawsmith-id')).sort().join();
  return ${drawnOrder('node', 'x')} === d.nodes.map(n => n.id).join() &&
    ${LINES} === d.edges.length &&
    diamonds === d.nodes.filter(n => n.shape === 'diamond').map(n => n.id).sort().join() &&
    ${IN_VIEW};
})()`;
/** Holds the picture to the document after `what`, waiting for it to be
 *  drawn again. */
const shown = async (what: string) => {
  const ok = await page.wait(SHOWN);
  const seen = await evaluate<string>(
    `${drawnOrder('node', 'x')} + ' lines ' + ${LINES} + ' in view ' + ${IN_VIEW}`
  );
  check(`the picture follows ${what}`, ok, seen);
  // A timeline that grew is fitted again with a glide: what is pressed
  // next is pressed where it comes to rest.
  await page.still();
};
const button = (word: string) =>
  evaluate(
    `[...document.querySelectorAll('#tools button')].find(b => b.textContent === ${JSON.stringify(word)}).click()`
  );

try {
  await page.open('timeline.html', 5);
  await page.picture('opened');
  check(
    'the timeline is drawn from its text, the text shown beside it',
    (await order()) === START &&
      (await text()).startsWith('timeline: Our first year\n- Idea\n'),
    `${await order()} | ${(await text()).slice(0, 40)}`
  );
  await shown('the timeline as opened');
  const tools = await evaluate<string>(
    `[...document.querySelectorAll('#tools button, #tools label')].map(b => b.textContent.trim()).join('|')`
  );
  check(
    'the tool bar is made from the kind’s own words',
    tools === 'Add event after|Add milestone after|Milestone|Undo|Redo',
    tools
  );

  // A drag of the first event to the gap after the fourth.
  const from = await page.nodeCentre('event:1');
  const fourth = await page.nodeCentre('event:4');
  const fifth = await page.nodeCentre('event:5');
  const gap = { x: (fourth.x + fifth.x) / 2, y: from.y + 4 };
  const steps = await page.undoSteps();
  let held = { line: false, words: '', still: '' };
  await page.drag(from, gap, async () => {
    await need(`!!${SESSION}.getOverlay().insert`);
    const line = await evaluate<{ x: number; top: number; bottom: number }>(
      `(() => { const r = document.querySelector('.drawsmith-insert').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }; })()`
    );
    held = {
      line:
        Math.abs(line.x - gap.x) < 6 &&
        line.top < from.y &&
        line.bottom > from.y,
      words: await evaluate<string>(`${SESSION}.getOverlay().hint?.text ?? ''`),
      still: await order(),
    };
    await page.picture('dragged');
  });
  check(
    'a dragged event shows the line in the gap it would land in',
    held.line
  );
  check(
    'the landing’s words name where it lands',
    held.words === 'After Beta',
    held.words
  );
  check('nothing changes before the drop', held.still === START, held.still);
  await need(`${STORE}.getState().doc.nodes[3].id === 'event:1'`);
  check(
    'the drop moves the event there, as one undo step, and the text follows',
    (await order()) === 'event:2,event:3,event:4,event:1,event:5' &&
      (await page.undoSteps()) === steps + 1 &&
      (await text()).includes('- Beta\n- Idea\n* Launch'),
    `${await order()} ${await page.undoSteps()}`
  );
  await shown('an event dragged to another gap');
  await page.picture('moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'event:1'`);
  await shown('the undoing of the drag');

  // The last event dragged before the first.
  const last = await page.nodeCentre('event:5');
  const start = await page.nodeCentre('event:1');
  await page.drag(last, { x: start.x - 60, y: last.y });
  await need(`${STORE}.getState().doc.nodes[0].id === 'event:5'`);
  check(
    'the last event dragged before the first becomes the first',
    (await order()) === 'event:5,event:1,event:2,event:3,event:4',
    await order()
  );
  await shown('an event dragged to the start');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'event:1'`);

  // The same move by an arrow key.
  await select('event:1');
  await press(KEYS.ArrowRight);
  await need(`${STORE}.getState().doc.nodes[1].id === 'event:1'`);
  const said = await evaluate<string>(`${SESSION}.getAnnouncement()`);
  check(
    'an arrow key moves the event a turn, and says where',
    (await order()) === 'event:2,event:1,event:3,event:4,event:5' &&
      said === 'After First sketch',
    `${await order()} ${said}`
  );
  await shown('an arrow key');
  await press(KEYS.ArrowLeft);
  await need(`${STORE}.getState().doc.nodes[0].id === 'event:1'`);
  await shown('the other arrow key');
  await evaluate(`${STORE}.undo()`);
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'event:1'`);

  // Enter adds an event after the selected one, joined into the chain.
  await select('event:2');
  await press(KEYS.Enter);
  await need(`${STORE}.getState().doc.nodes.length === 6`);
  const chain = await evaluate<string>(
    `(() => { const d = ${STORE}.getState().doc; return d.edges.map(e => d.nodes.findIndex(n => n.id === e.from) + '>' + d.nodes.findIndex(n => n.id === e.to)).join(); })()`
  );
  check(
    'Enter adds an event after the selected one, joined into the chain',
    (await labels()).startsWith('Idea,First sketch,Event,Funded') &&
      chain === '0>1,1>2,2>3,3>4,4>5',
    `${await labels()} ${chain}`
  );
  await shown('Enter');
  await press(KEYS.Enter, 8);
  await need(`${STORE}.getState().doc.nodes.length === 7`);
  check(
    'Shift with Enter adds a milestone after the selected one',
    await evaluate<boolean>(
      `${STORE}.getState().doc.nodes[3].shape === 'diamond'`
    ),
    await labels()
  );
  await shown('Shift with Enter');
  await evaluate(
    `(() => { while (${STORE}.getState().canUndo) ${STORE}.undo(); })()`
  );
  await need(`${STORE}.getState().doc.nodes.length === 5`);
  await shown('the events added undone');

  // The plus beside the last event adds one after it.
  await select('event:5');
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  await page.picture('plus');
  await page.click(await page.centreOf(PLUS));
  await need(`${STORE}.getState().doc.nodes.length === 6`);
  check(
    'the plus by the last event adds one after it',
    (await labels()).endsWith('Launch,Event'),
    await labels()
  );
  await shown('the plus');
  // The plus moves to the new last event, still in view, and adds again.
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  await page.click(await page.centreOf(PLUS));
  await need(`${STORE}.getState().doc.nodes.length === 7`);
  await shown('the plus pressed again');
  await page.click(await page.centreOf(PLUS));
  await need(`${STORE}.getState().doc.nodes.length === 8`);
  check(
    'the plus pressed three times adds three events at the end',
    (await labels()).endsWith('Launch,Event,Event,Event'),
    await labels()
  );
  await shown('the plus pressed a third time');
  await page.picture('grown');
  await evaluate(
    `(() => { while (${STORE}.getState().canUndo) ${STORE}.undo(); })()`
  );
  await need(`${STORE}.getState().doc.nodes.length === 5`);

  // The tool bar's switch makes the selected event a milestone, and its
  // row adds a milestone after it.
  await select('event:2');
  const box = '#tools input[data-field=milestone]';
  await need(
    `!document.querySelector(${JSON.stringify(box)}).disabled && !document.querySelector(${JSON.stringify(box)}).checked`
  );
  await page.click(await page.centreOf(box));
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'event:2')?.shape === 'diamond'`
  );
  check(
    'the switch makes the selected event a milestone, and the text says so',
    (await text()).includes('* First sketch') &&
      (await evaluate<boolean>(
        `document.querySelector(${JSON.stringify(box)}).checked`
      )),
    await text()
  );
  await shown('the switch');
  await page.picture('milestone');
  await button('Undo');
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'event:2')?.shape !== 'diamond'`
  );
  await shown('Undo');
  await button('Redo');
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'event:2')?.shape === 'diamond'`
  );
  await shown('Redo');
  await evaluate(`${STORE}.undo()`);
  await select('event:2');
  await page.click(await page.centreOf('#tools button:nth-of-type(2)'));
  await need(`${STORE}.getState().doc.nodes.length === 6`);
  check(
    'the tool bar’s row adds a milestone after the selected event',
    await evaluate<boolean>(
      `${STORE}.getState().doc.nodes[2].shape === 'diamond'`
    ),
    await labels()
  );
  await shown('a milestone added from the tool bar');
  // Its other row adds an event, again and again, the timeline growing
  // in view.
  for (let i = 0; i < 4; i++) await button('Add event after');
  await need(`${STORE}.getState().doc.nodes.length === 10`);
  await shown('four events added from the tool bar');
  await page.picture('added');
  await evaluate(
    `(() => { while (${STORE}.getState().canUndo) ${STORE}.undo(); })()`
  );
  await need(`${STORE}.getState().doc.nodes.length === 5`);

  // In a narrow window, events added by keys from a clicked event: the
  // click moves no view, so the view is still fitted and the timeline
  // that grows past its edge is fitted again.
  await browser.setScreen({ width: 800, height: 800, scale: 1, mobile: false });
  await page.open('timeline.html', 5);
  await page.still();
  await select('event:5');
  for (let i = 0; i < 2; i++) {
    await press(KEYS.Enter);
    await need(`${STORE}.getState().doc.nodes.length === ${6 + i}`);
    await press(KEYS.Escape);
  }
  await shown('two events added by keys from a clicked event, narrow');
  await page.picture('narrow-added');
  await browser.setScreen(null);
  await page.open('timeline.html', 5);

  // Text typed beside the picture is read back as the kind's.
  await evaluate(`(() => {
    const t = document.querySelector('#text');
    t.value = 'timeline: Short\\n- One\\n* Two\\n- Three\\n';
    t.dispatchEvent(new Event('input'));
  })()`);
  await need(`${STORE}.getState().doc.nodes.length === 3`);
  await need(`(${SESSION}.getGeometry()?.nodes.length ?? 0) === 3`);
  await page.picture('typed');
  check(
    'text typed beside it is read as the timeline',
    (await labels()) === 'One,Two,Three' &&
      (await evaluate<string>(`${STORE}.getState().doc.nodes[1].shape`)) ===
        'diamond',
    await labels()
  );
  await shown('the text typed');

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
  await page.finish();
} catch (error) {
  await page.finish(error);
}
