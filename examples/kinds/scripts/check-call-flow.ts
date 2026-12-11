// Builds the example, serves it, and holds the call flow page: the
// library's sequence diagram made a kind of the host's own, as a region
// beside a plain sequence region on a free canvas. Both are drawn as
// sequence diagrams; a call flow lifeline dragged past another moves
// there as one undo step, drawn in its new column with its lines turned,
// the plain region drawn where it was; the call flow's own key answers a
// message with a reply drawn right after it; its lifelines show no tail handle
// where the plain one's do; and the tool bar says the call flow's own
// word. Pictures go to --pictures.
//
//   bun scripts/check-call-flow.ts                (from examples/kinds)
//   bun scripts/check-call-flow.ts --engine webkit

import { CTRL, META } from '@drawsmith/checks/browser';
import { drawnOrder, kindPage, SESSION, STORE } from './kind-page.ts';

const page = await kindPage('call-flow');
const { browser, check, need, evaluate } = page;

/** The lifelines of the region `group`, in order. */
const lifelines = (group: string) =>
  evaluate<string>(
    `${STORE}.getState().doc.nodes.filter(n => n.shape === 'lifeline' && n.group === ${JSON.stringify(group)}).map(n => n.id).join()`
  );
const messages = () =>
  evaluate<string>(`${STORE}.getState().doc.edges.map(e => e.id).join()`);
const stemOf = (id: string) =>
  evaluate<number>(
    `${SESSION}.getGeometry()?.nodes.find(n => n.id === ${JSON.stringify(id)})?.stem ?? 0`
  );
/** The ids drawn along `axis`, kept to those `ids` names: an expression. */
const drawnAmong = (kind: 'node' | 'edge', axis: 'x' | 'y', ids: string) =>
  `${drawnOrder(kind, axis)}.split(',').filter(id => (${ids}).includes(id)).join()`;
/** The lifelines of the region `group` in the store, as an expression. */
const inRegion = (group: string) =>
  `${STORE}.getState().doc.nodes.filter(n => n.group === ${JSON.stringify(group)}).map(n => n.id)`;
/** Whether the picture shows the document as it stands: each region's
 *  lifelines drawn left to right in the store's order, and the messages
 *  top to bottom in the store's order. */
const SHOWN = `(() => {
  const d = ${STORE}.getState().doc;
  return ${drawnAmong('node', 'x', inRegion('calls'))} === ${inRegion('calls')}.join() &&
    ${drawnAmong('node', 'x', inRegion('order'))} === ${inRegion('order')}.join() &&
    ${drawnOrder('edge', 'y')} === d.edges.map(e => e.id).join();
})()`;
/** Holds the picture to the document after `what`, waiting for it to be
 *  drawn again. */
const shown = async (what: string) => {
  const ok = await page.wait(SHOWN);
  const seen = await evaluate<string>(
    `${drawnOrder('node', 'x')} + ' / ' + ${drawnOrder('edge', 'y')}`
  );
  check(`the picture follows ${what}`, ok, seen);
};
/** The first and last points of the line `id` as drawn on the page. */
const drawnEnds = (id: string) =>
  evaluate<{
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(
    `(() => { const p = ${SESSION}.getGeometry()?.edges.find(e => e.id === ${JSON.stringify(id)})?.points; return p && p.length > 1 ? { from: p[0], to: p[p.length - 1] } : null; })()`
  );
/** Where the nodes named are drawn: the left of each box. */
const drawnX = (ids: string[]) =>
  evaluate<number[]>(
    `(() => { const g = ${SESSION}.getGeometry(); return ${JSON.stringify(ids)}.map(id => { const n = g?.nodes.find(n => n.id === id); return n ? n.x : NaN; }); })()`
  );
const select = async (ids: string[]) => {
  await evaluate(`${STORE}.select(${JSON.stringify(ids)})`);
  await need(
    `${STORE}.getState().selection.join() === ${JSON.stringify(ids.join())}`
  );
};

try {
  await page.open('call-flow.html', 5);
  await page.picture('opened');
  check(
    'the call flow and the plain sequence diagram are both drawn with tails',
    (await stemOf('caller')) > 0 &&
      (await stemOf('callee')) > 0 &&
      (await stemOf('shop')) > 0,
    `${await stemOf('caller')} ${await stemOf('shop')}`
  );
  const tools = await evaluate<string>(
    `[...document.querySelectorAll('#tools button')].map(b => b.textContent.trim()).join('|')`
  );
  check(
    'the tool bar says the call flow’s own word for tidying it',
    tools.includes('Tidy up the call flow'),
    tools
  );

  await shown('the call flow as opened');
  const plainBefore = await drawnX(['shop', 'stock']);

  // A drag of the caller's header past the callee's.
  const from = await page.nodeCentre('caller');
  const callee = await page.nodeCentre('callee');
  const to = { x: callee.x + 80, y: from.y };
  const steps = await page.undoSteps();
  await page.drag(from, to, async () => {
    await page.picture('dragged');
  });
  await need(`${STORE}.getState().doc.nodes[2].id === 'caller'`);
  check(
    'a call flow lifeline dragged past another moves there, as one undo step',
    (await lifelines('calls')) === 'switch,callee,caller' &&
      (await page.undoSteps()) === steps + 1,
    `${await lifelines('calls')} ${await page.undoSteps()}`
  );
  check(
    'the plain sequence region beside it is left as it was',
    (await lifelines('order')) === 'shop,stock',
    await lifelines('order')
  );
  await shown('a lifeline dragged past another');
  const dial = await drawnEnds('dial');
  check(
    'the caller’s dial is drawn from its new column, leftwards to the switch',
    !!dial && dial.from.x > dial.to.x,
    JSON.stringify(dial)
  );
  const plainAfter = await drawnX(['shop', 'stock']);
  check(
    'the plain sequence region is drawn where it was',
    plainAfter.join() === plainBefore.join(),
    `${plainBefore} -> ${plainAfter}`
  );
  await page.picture('moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'caller'`);
  await shown('the undoing of the drag');

  // Its own key answers the selected message.
  const mod = (await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  ))
    ? META
    : CTRL;
  await select(['ring']);
  await evaluate(`document.querySelector('#editor').focus()`);
  const before = await messages();
  const E = { key: 'e', code: 'KeyE', keyCode: 69 };
  await browser.key('down', E, mod);
  await browser.key('up', E, mod);
  await need(`${STORE}.getState().doc.edges.length === 5`);
  const answer = await evaluate<string>(
    `(() => { const e = ${STORE}.getState().doc.edges[2]; return [e.from, e.to, e.messageType].join(); })()`
  );
  check(
    'Mod+E answers the selected message with a reply right after it',
    answer === 'callee,switch,return',
    `${before} -> ${await messages()} (${answer})`
  );
  const replyId = await evaluate<string>(`${STORE}.getState().doc.edges[2].id`);
  await shown('the reply added');
  const reply = await drawnEnds(replyId);
  check(
    'the reply is drawn from the callee back to the switch',
    !!reply && reply.from.x > reply.to.x,
    JSON.stringify(reply)
  );
  await page.picture('answered');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.edges.length === 4`);
  await shown('the reply undone');

  // The tail handle shows by a plain lifeline and not by a call flow's.
  const tail = () =>
    evaluate<boolean>(
      `${SESSION}.getOverlay().handles.some(h => h.handle === 'tail') || ${SESSION}.getOverlay().kindHandles.some(h => h.name === 'tail')`
    );
  await select(['switch']);
  await page.picture('selected');
  const mine = await tail();
  await select(['shop']);
  const plain = await tail();
  check(
    'a call flow lifeline has no tail handle, where a plain one has',
    !mine && plain,
    `call flow ${mine}, plain ${plain}`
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
