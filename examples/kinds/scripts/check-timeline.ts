// Builds the example, serves it, and holds the timeline page: the kind
// written outside the library on a page with no framework. An event
// dragged to another turn shows the line and words of where it would
// land and moves there as one undo step; an arrow key moves it a turn;
// Enter adds one after it; the plus by the last event adds one; the tool
// bar, made from what the kind says of itself, runs its rows and its
// switch; and the kind's text follows the picture and is read back when
// it is typed. Pictures go to --pictures.
//
//   bun scripts/check-timeline.ts                (from examples/kinds)
//   bun scripts/check-timeline.ts --engine webkit

import { KEYS } from '@drawsmith/checks/page-checks';
import { kindPage, SESSION, STORE } from './kind-page.ts';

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

try {
  await page.open('timeline.html', 5);
  await page.picture('opened');
  check(
    'the timeline is drawn from its text, the text shown beside it',
    (await order()) === START &&
      (await text()).startsWith('timeline: Our first year\n- Idea\n'),
    `${await order()} | ${(await text()).slice(0, 40)}`
  );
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
  await page.picture('moved');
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
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.length === 5`);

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
  await evaluate(`${STORE}.undo()`);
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
  await page.picture('milestone');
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
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.length === 5`);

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

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
  await page.finish();
} catch (error) {
  await page.finish(error);
}
