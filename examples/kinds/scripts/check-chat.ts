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
// the tool bar's switch makes a message a reply;
// and the kind's text follows the picture and is read back when typed.
// Pictures go to --pictures.
//
//   bun scripts/check-chat.ts                    (from examples/kinds)
//   bun scripts/check-chat.ts --engine webkit

import { ALT } from '@drawsmith/checks/browser';
import { KEYS } from '@drawsmith/checks/page-checks';
import { kindPage, SESSION, STORE } from './kind-page.ts';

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
  await page.picture('moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);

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
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);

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
  await page.picture('person-moved');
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
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 5`);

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
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges[1].id === 'm:2'`);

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
  await evaluate(`${STORE}.undo()`);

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

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
  await page.finish();
} catch (error) {
  await page.finish(error);
}
