// A flowchart that arrives through EditorRoot's props: the page hands the
// recorded answer over as `source` with `streaming`, the status line reads
// useStreaming, and Stop runs the action stopStreaming. Play, see the
// status grow, press Stop, see nothing more arrive while the host's text
// goes on, undo the writing, and a failed request that leaves its half
// line out.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/stream-react.ts          (from examples/react-vite)

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Text that arrives through the props, stopped and undone. */
export async function run(page: EditPage): Promise<void> {
  const { browser, errors, evaluate, need, shot, STORE, ED, ORIGIN, check } =
    page;

  console.log('\na flowchart written through the props, stopped and undone');
  // Two characters every 120 ms: the whole answer takes about forty
  // seconds, so Stop comes while it still arrives.
  await browser.goto(`${ORIGIN}/stream-react.html?tick=120&chunk=2`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  await evaluate('document.fonts.ready.then(() => true)');
  const errorsBefore = errors.length;

  const docNow = async () => JSON.parse(await page.doc()) as DiagramDoc;
  const text = (which: string) =>
    evaluate<string>(
      `document.querySelector('[data-stream=${which}]').textContent`
    );
  const press = (which: string) =>
    evaluate(`document.querySelector('[data-stream=${which}]').click()`);
  const drawn = (id: string) =>
    `!!${ED()}.getGeometry()?.nodes.some(n => n.id === '${id}')`;
  const steps = () =>
    evaluate<(string | null)[]>(
      `${STORE()}.getState().history.undo.map(s => s.name.command ?? null)`
    );

  await press('play');
  await need(
    "document.querySelector('[data-stream=status]').textContent.startsWith('Writing')"
  );
  await need(drawn('Reserve'), 20_000);
  const growing = await text('status');
  check(
    'the status says a writing is open and counts what it has added',
    /^Writing: \d+ elements$/.test(growing) &&
      (await text('step')) === 'Writing…' &&
      (await steps()).join() === 'stream',
    `${growing} / ${await text('step')}`
  );
  const stopEnabled = await evaluate<boolean>(
    "!document.querySelector('[data-stream=stop]').disabled"
  );
  check('Stop is offered while the writing is open', stopEnabled);
  await shot('stream-react-writing');

  // Stop by the button: the host hears of it and ends its request.
  await press('stop');
  await need(
    "document.querySelector('[data-stream=status]').textContent.startsWith('Writing stopped.')"
  );
  const stoppedAt = (await docNow()).nodes.length;
  await Bun.sleep(1200);
  const after = await docNow();
  const said = await text('status');
  check(
    'Stop ends the writing where it is and nothing more arrives',
    after.nodes.length === stoppedAt &&
      !after.nodes.some(n => n.id === 'Done') &&
      /^Writing stopped\. \d+ elements added\.$/.test(said) &&
      (await evaluate<string[]>('window.streamPage.ends()')).join() ===
        'stopped',
    `${stoppedAt} then ${after.nodes.length}: ${said}`
  );
  const named = await text('step');
  check(
    'the history names the step by what it wrote',
    /^Wrote \d+ elements$/.test(named),
    named
  );
  await shot('stream-react-stopped');

  // Undo takes the writing back as one step.
  await press('undo');
  await need(`${STORE()}.getState().doc.nodes.length === 0`);
  check(
    'Undo takes back everything written, as one step',
    (await docNow()).edges.length === 0 && (await steps()).length === 0
  );

  // A failed request: the half line that had arrived stays out. The ids
  // the undone writing held are kept for its redo, so this one's boxes
  // may have other ids: they are told by their words.
  await press('play');
  await need(
    `${ED()}.getGeometry()?.nodes.length >= 3 && ${STORE()}.getState().doc.nodes.length >= 3`,
    20_000
  );
  await press('fail');
  await need('window.streamPage.ends().length === 2');
  const failed = await docNow();
  const words = failed.nodes.map(n => String(n.label ?? ''));
  const whole = [
    'Order placed',
    'In stock?',
    'Reserve items',
    'Place back order',
    'Tell the customer',
    'Take payment',
    'Paid?',
    'Pack the parcel',
    'Ask for another card',
    'Hand to the courier',
    'Send tracking link',
    'Delivered',
  ];
  check(
    'a failed request ends the writing as stopped, with no half box',
    (await evaluate<string[]>('window.streamPage.ends()')).join() ===
      'stopped,stopped' &&
      words.length >= 3 &&
      words.every(w => whole.includes(w)),
    words.join(' | ')
  );
  check(
    'no page errors while text arrived through the props',
    errors.length === errorsBefore,
    errors.slice(errorsBefore).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
