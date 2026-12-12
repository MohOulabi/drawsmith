// Builds the example, serves it, and holds the conversation page: a
// sequence-like kind written outside the library, with its own layout,
// its own lines and a shape the kind brings. Each person is a column
// as long as the talk; a message dragged up or down shows the line and
// words of the turn it would take and moves there as one undo step; Alt
// with an arrow moves it a turn; a person dragged sideways takes another
// column; a line drawn from one person to another with the connect tool
// sends a message at the turn it is let go, and so does a person's line
// dragged with the select tool; the plus under a selected
// message sends a reply and the arrows by it move it earlier or later;
// the tool bar's switch makes a message a reply, its rows send a reply
// and add a person, and its Undo and Redo step back and on;
// and the kind's text follows the picture and is read back when typed.
// After each of them the picture is held to the document: the messages
// drawn top to bottom in the document's order, the people left to right,
// a line per message and the replies dashed.
// Pictures go to --pictures.
//
//   bun scripts/check-chat.ts                    (from examples/kinds)
//   bun scripts/check-chat.ts --engine webkit

import { ALT } from '@drawsmith/checks/browser';
import { KEYS } from '@drawsmith/checks/page-checks';
import { drawnOrder, kindPage, SESSION, STORE } from './kind-page.ts';

const PLUS =
  '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="replyTo"]';
const page = await kindPage('chat');
const { browser, check, need, evaluate } = page;

const messages = () =>
  evaluate<string>(`${STORE}.getState().doc.edges.map(e => e.id).join()`);
const people = () =>
  evaluate<string>(`${STORE}.getState().doc.nodes.map(n => n.id).join()`);
const text = () => evaluate<string>('window.editPage.text()');
const middleOf = async (id: string) => {
  const [a, b] = await page.linePoints(id);
  if (!a || !b) throw new Error(`${id} has no line`);
  // A little off the middle, clear of the label above it.
  return { x: a.x + (b.x - a.x) * 0.35, y: a.y };
};
const select = async (id: string) => {
  await page.click(await middleOf(id));
  await need(`${STORE}.getState().selection.join() === ${JSON.stringify(id)}`);
};
const START = 'm:1,m:2,m:3,m:4,m:5';

const LINES = `[...document.querySelectorAll('#editor g[data-drawsmith-part=edge][data-drawsmith-kind=edge]')]`;
const DASHED = `${LINES}.filter(g => g.querySelector('[stroke-dasharray]')).map(g => g.getAttribute('data-drawsmith-id')).sort().join()`;
/** Whether the picture shows the document as it stands. */
const SHOWN = `(() => {
  const d = ${STORE}.getState().doc;
  return ${drawnOrder('edge', 'y')} === d.edges.map(e => e.id).join() &&
    ${drawnOrder('node', 'x')} === d.nodes.map(n => n.id).join() &&
    ${LINES}.length === d.edges.length &&
    ${DASHED} === d.edges.filter(e => e.dash).map(e => e.id).sort().join();
})()`;
/** Holds the picture to the document after `what`, waiting for it to be
 *  drawn again. */
const shown = async (what: string) => {
  const ok = await page.wait(SHOWN);
  const seen = await evaluate<string>(
    `${drawnOrder('edge', 'y')} + ' / ' + ${drawnOrder('node', 'x')} + ' dashed ' + ${DASHED}`
  );
  check(`the picture follows ${what}`, ok, seen);
};
const button = (word: string) =>
  evaluate(
    `[...document.querySelectorAll('#tools button')].find(b => b.textContent === ${JSON.stringify(word)}).click()`
  );

try {
  await page.open('chat.html', 3);
  await page.picture('opened');
  const tall = await evaluate<boolean>(`(() => {
    const g = ${SESSION}.getGeometry();
    const last = g.edges.find(e => e.id === 'm:5').points.at(-1).y;
    return g.nodes.every(n => n.y + n.h > last);
  })()`);
  check(
    'each person is a column as long as the talk, drawn by the kind’s layout',
    tall &&
      (await messages()) === START &&
      (await evaluate<number>(
        `document.querySelectorAll('#editor [data-drawsmith-kind=node] line').length`
      )) === 3,
    String(tall)
  );
  await shown('the conversation as opened');

  // A message dragged below the last one.
  const from = await middleOf('m:2');
  const last = await page.linePoints('m:5');
  const below = { x: from.x, y: (last.at(-1)?.y ?? 0) + 30 };
  const steps = await page.undoSteps();
  let held = { line: false, words: '', still: '' };
  await page.drag(from, below, async () => {
    await need(`!!${SESSION}.getOverlay().insert`);
    const line = await evaluate<{ y: number; w: number }>(
      `(() => { const r = document.querySelector('.drawsmith-insert').getBoundingClientRect(); return { y: r.top + r.height / 2, w: r.width }; })()`
    );
    held = {
      line: line.y > (last.at(-1)?.y ?? 0) && line.w > 300,
      words: await evaluate<string>(`${SESSION}.getOverlay().hint?.text ?? ''`),
      still: await messages(),
    };
    await page.picture('dragged');
  });
  check(
    'a dragged message shows the line across the turn it would take',
    held.line
  );
  check(
    'the landing’s words name where it lands',
    held.words === 'After Add it to my calendar',
    held.words
  );
  check('nothing changes before the drop', held.still === START, held.still);
  await need(`${STORE}.getState().doc.edges.at(-1).id === 'm:2'`);
  check(
    'the drop moves the message there, as one undo step, and the text follows',
    (await messages()) === 'm:1,m:3,m:4,m:5,m:2' &&
      (await page.undoSteps()) === steps + 1 &&
      (await text()).endsWith('Host -> Kitchen: Can we seat two at eight?\n'),
    `${await messages()} ${await page.undoSteps()}`
  );
  await shown('a message dragged to the end');
  await page.picture('moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);
  await shown('the undoing of the drag');

  // A message dragged above the first one.
  const second = await middleOf('m:2');
  const top = await page.linePoints('m:1');
  await page.drag(second, { x: second.x, y: (top[0]?.y ?? 0) - 25 });
  await need(`${STORE}.getState().doc.edges[0].id === 'm:2'`);
  check(
    'a message dragged above the first becomes the first',
    (await messages()) === 'm:2,m:1,m:3,m:4,m:5',
    await messages()
  );
  await shown('a message dragged to the start');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[0].id === 'm:1'`);

  // Alt with the up arrow moves a message a turn earlier.
  await select('m:3');
  await browser.key('down', KEYS.ArrowUp, ALT);
  await browser.key('up', KEYS.ArrowUp, ALT);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:3'`);
  check(
    'Alt with the up arrow moves a message a turn earlier',
    (await messages()) === 'm:1,m:3,m:2,m:4,m:5',
    await messages()
  );
  await shown('Alt with the up arrow');
  await browser.key('down', KEYS.ArrowDown, ALT);
  await browser.key('up', KEYS.ArrowDown, ALT);
  await need(`${STORE}.getState().doc.edges[2].id === 'm:3'`);
  await shown('Alt with the down arrow');
  // The plain arrows move the selected message too, as the status says.
  await browser.key('down', KEYS.ArrowDown);
  await browser.key('up', KEYS.ArrowDown);
  await need(`${STORE}.getState().doc.edges[3].id === 'm:3'`);
  check(
    'the down arrow moves the selected message a turn later',
    (await messages()) === 'm:1,m:2,m:4,m:3,m:5',
    await messages()
  );
  await shown('the down arrow');
  await evaluate(
    `(() => { while (${STORE}.getState().canUndo) ${STORE}.undo(); })()`
  );
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);
  await shown('three steps undone');

  // A person dragged by the name to the left of the first column.
  const kitchen = await page.nodeCentre('p:Kitchen');
  const guest = await page.nodeCentre('p:Guest');
  const head = await evaluate<number>(
    `${SESSION}.getGeometry().nodes.find(n => n.id === 'p:Kitchen').y`
  );
  const nameAt = {
    x: kitchen.x,
    y: (await page.toScreen({ x: 0, y: head + 20 })).y,
  };
  let personWords = '';
  await page.drag(nameAt, { x: guest.x - 120, y: nameAt.y }, async () => {
    personWords = await evaluate<string>(
      `${SESSION}.getOverlay().hint?.text ?? ''`
    );
    await page.picture('person-dragged');
  });
  await need(`${STORE}.getState().doc.nodes[0].id === 'p:Kitchen'`);
  await need(
    `(() => { const g = ${SESSION}.getGeometry(); const x = id => g.nodes.find(n => n.id === id).x; return x('p:Kitchen') < x('p:Guest'); })()`
  );
  check(
    'a person dragged by the name takes another column',
    (await people()) === 'p:Kitchen,p:Guest,p:Host' &&
      personWords === 'Before Guest',
    `${await people()} ${personWords}`
  );
  await shown('a person dragged to the first column');
  await page.picture('person-moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'p:Guest'`);
  await shown('the undoing of the person’s move');

  // A person dragged right, past the last column.
  const first = await page.nodeCentre('p:Guest');
  const lastColumn = await page.nodeCentre('p:Kitchen');
  await page.drag(
    { x: first.x, y: nameAt.y },
    { x: lastColumn.x + 120, y: nameAt.y }
  );
  await need(`${STORE}.getState().doc.nodes[2].id === 'p:Guest'`);
  check(
    'a person dragged past the last column takes the last column',
    (await people()) === 'p:Host,p:Kitchen,p:Guest',
    await people()
  );
  await shown('a person dragged to the last column');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'p:Guest'`);

  // A line drawn from a person's name to another's column with the
  // connect tool sends a message at the turn it is let go.
  await evaluate(`${SESSION}.setTool('connect')`);
  const guestName = await page.toScreen({ x: 0, y: head + 20 });
  const startAt = { x: guest.x, y: guestName.y };
  const kitchenEnd = await page.linePoints('m:5');
  const endAt = { x: kitchen.x, y: (kitchenEnd.at(-1)?.y ?? 0) + 20 };
  let sendWords = '';
  await page.drag(startAt, endAt, async () => {
    sendWords = await evaluate<string>(
      `${SESSION}.getOverlay().hint?.text ?? ''`
    );
    await page.picture('sending');
  });
  await need(`${STORE}.getState().doc.edges.length === 6`);
  const sent = await evaluate<{ from: string; to: string } | null>(
    `(() => { const e = ${STORE}.getState().doc.edges.at(-1); return e ? { from: e.from, to: e.to } : null; })()`
  );
  check(
    'a line drawn from one person to another sends a message there',
    sent?.from === 'p:Guest' &&
      sent?.to === 'p:Kitchen' &&
      sendWords === 'Sends to Kitchen',
    `${JSON.stringify(sent)} ${sendWords}`
  );
  await shown('a message sent with the connect tool');
  await evaluate(`${SESSION}.setTool('select')`);
  await page.picture('sent');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 5`);

  // A person's line, a named part of their shape, dragged to another
  // column sends a message, with the select tool.
  // Pressed between two rows, clear of every message's line.
  const stemY =
    (((await page.linePoints('m:1'))[0]?.y ?? 0) +
      ((await page.linePoints('m:2'))[0]?.y ?? 0)) /
    2;
  let stemWords = '';
  await page.drag(
    { x: guest.x, y: stemY },
    { x: kitchen.x, y: endAt.y },
    async () => {
      stemWords = await evaluate<string>(
        `${SESSION}.getOverlay().hint?.text ?? ''`
      );
      await page.picture('sending-from-line');
    }
  );
  await need(`${STORE}.getState().doc.edges.length === 6`);
  const fromLine = await evaluate<{ from: string; to: string } | null>(
    `(() => { const e = ${STORE}.getState().doc.edges.at(-1); return e ? { from: e.from, to: e.to } : null; })()`
  );
  check(
    'a person’s line dragged to another column sends a message there',
    fromLine?.from === 'p:Guest' &&
      fromLine?.to === 'p:Kitchen' &&
      stemWords === 'Sends to Kitchen',
    `${JSON.stringify(fromLine)} ${stemWords}`
  );
  await shown('a message sent from a person’s line');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 5`);

  // The plus under a selected message sends a reply straight after it.
  await select('m:1');
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  await page.picture('plus');
  await page.click(await page.centreOf(PLUS));
  await need(`${STORE}.getState().doc.edges.length === 6`);
  const reply = await evaluate<{
    from: string;
    to: string;
    dash: boolean;
  }>(
    `(() => { const e = ${STORE}.getState().doc.edges[1]; return { from: e.from, to: e.to, dash: e.dash === true }; })()`
  );
  check(
    'the plus under a message sends a reply straight after it',
    reply.from === 'p:Host' && reply.to === 'p:Guest' && reply.dash,
    JSON.stringify(reply)
  );
  await shown('a reply sent by the plus');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 5`);
  await shown('the undoing of the reply');

  // The arrow up by a selected message moves it a turn earlier.
  await select('m:3');
  const EARLIER =
    '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="earlier"]';
  await need(`!!document.querySelector(${JSON.stringify(EARLIER)})`);
  await page.picture('arrows');
  await page.click(await page.centreOf(EARLIER));
  await need(`${STORE}.getState().doc.edges[1].id === 'm:3'`);
  check(
    'the arrow up by a selected message moves it a turn earlier',
    (await messages()) === 'm:1,m:3,m:2,m:4,m:5',
    await messages()
  );
  await shown('the arrow up');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);

  // The arrow down by the first message, pressed twice, moves it two
  // turns later, the arrows following it.
  await select('m:1');
  const LATER =
    '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="later"]';
  await need(`!!document.querySelector(${JSON.stringify(LATER)})`);
  await page.click(await page.centreOf(LATER));
  await need(`${STORE}.getState().doc.edges[1].id === 'm:1'`);
  await shown('the arrow down');
  await page.click(await page.centreOf(LATER));
  await need(`${STORE}.getState().doc.edges[2].id === 'm:1'`);
  check(
    'the arrow down by a message, pressed twice, moves it two turns later',
    (await messages()) === 'm:2,m:3,m:1,m:4,m:5' &&
      (await page.selection()).join() === 'm:1',
    await messages()
  );
  await shown('the arrow down pressed again');
  await page.picture('later-twice');

  // The tool bar's Undo and Redo step back and on.
  await button('Undo');
  await need(`${STORE}.getState().doc.edges[1].id === 'm:1'`);
  await shown('Undo');
  await button('Redo');
  await need(`${STORE}.getState().doc.edges[2].id === 'm:1'`);
  await shown('Redo');
  await evaluate(
    `(() => { while (${STORE}.getState().canUndo) ${STORE}.undo(); })()`
  );
  await need(`${STORE}.getState().doc.edges[0].id === 'm:1'`);

  // The tool bar's rows: a reply to the selected message, and a person
  // after the selected one.
  await select('m:2');
  await button('Send a reply');
  await need(`${STORE}.getState().doc.edges.length === 6`);
  check(
    'the tool bar sends a reply straight after the selected message',
    await evaluate<boolean>(
      `(() => { const e = ${STORE}.getState().doc.edges[2]; return e.from === 'p:Kitchen' && e.to === 'p:Host' && e.dash === true; })()`
    ),
    await messages()
  );
  await shown('a reply sent from the tool bar');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 5`);
  await page.click(await page.nodeCentre('p:Host'));
  await need(`${STORE}.getState().selection.join() === 'p:Host'`);
  await button('Add person');
  await need(`${STORE}.getState().doc.nodes.length === 4`);
  check(
    'the tool bar adds a person after the selected one',
    (await people()).startsWith('p:Guest,p:Host,') &&
      (await people()).endsWith(',p:Kitchen'),
    await people()
  );
  await shown('a person added from the tool bar');
  await page.picture('person-added');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.length === 3`);

  // The tool bar's switch makes the selected message a reply.
  await select('m:1');
  const box = '#tools input[data-field=reply]';
  await need(
    `!document.querySelector(${JSON.stringify(box)}).disabled && !document.querySelector(${JSON.stringify(box)}).checked`
  );
  await page.click(await page.centreOf(box));
  await need(`${STORE}.getState().doc.edges[0].dash === true`);
  await page.picture('reply');
  check(
    'the switch makes the selected message a reply, and the text says so',
    (await text()).includes('Guest --> Host: A table for two tonight?'),
    await text()
  );
  await shown('the switch');
  await evaluate(`${STORE}.undo()`);
  await shown('the undoing of the switch');

  // In a small window, replies sent from the tool bar after a clicked
  // message: the click moves no view, so the view is still fitted and the
  // conversation that grows past its edge is fitted again.
  await browser.setScreen({ width: 800, height: 600, scale: 1, mobile: false });
  await page.open('chat.html', 3);
  await page.still();
  await select('m:5');
  for (let i = 0; i < 3; i++) {
    await button('Send a reply');
    await need(`${STORE}.getState().doc.edges.length === ${6 + i}`);
    await page.still();
  }
  await shown('three replies sent from a clicked message, small');
  const inView = await page.wait(`(() => {
    const view = document.querySelector('#editor').getBoundingClientRect();
    return [...document.querySelectorAll('#editor g[data-drawsmith-kind=node], #editor g[data-drawsmith-kind=edge]')].every(g => {
      const r = g.getBoundingClientRect();
      return r.left >= view.left - 1 && r.right <= view.right + 1 && r.top >= view.top - 1 && r.bottom <= view.bottom + 1;
    });
  })()`);
  check('every message and person stays in view as replies are sent', inView);
  await page.picture('small-replies');
  await browser.setScreen(null);
  await page.open('chat.html', 3);

  // Text typed beside the picture is read back as the conversation.
  await evaluate(`(() => {
    const t = document.querySelector('#text');
    t.value = 'chat: Short\\nAnn -> Bo: Hello\\nBo --> Ann: Hi\\n';
    t.dispatchEvent(new Event('input'));
  })()`);
  await need(`${STORE}.getState().doc.nodes.length === 2`);
  await need(`(${SESSION}.getGeometry()?.edges.length ?? 0) === 2`);
  await page.picture('typed');
  check(
    'text typed beside it is read as the conversation',
    (await people()) === 'p:Ann,p:Bo' && (await messages()) === 'm:1,m:2',
    `${await people()} ${await messages()}`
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
