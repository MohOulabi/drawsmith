// A host's canConnect, and marks changed at speed.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/host.ts                  (from examples/react-vite)
//   bun scripts/edit/host.ts --engine webkit

import { ALT } from '@drawsmith/checks/browser';
import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** A host's canConnect, and marks changed at speed. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    drag,
    key,
    chooseSample,
    pace,
    frameTimes,
    ORIGIN,
    check,
  } = page;

  // A host's canConnect, and marks changed at speed.
  console.log('\ncanConnect and marks');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const g = await geometry();
    const [first, second, third] = g.nodes;
    if (!first || !second || !third) throw new Error('too few nodes');
    /** The right connection point of node `id` on screen. */
    async function rightPoint(id: string): Promise<Point> {
      const b = (await geometry()).nodes.find(n => n.id === id) as Rect;
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return toScreen({ x: b.x + b.w + 20 / zoom, y: b.y + b.h / 2 });
    }
    const status = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    // Nothing goes into the second node, with a reason.
    await evaluate(
      `${ED()}.setCanConnect(q => q.to.id === '${second.id}' ? { allowed: false, reason: 'takes no input' } : true)`
    );
    const before = await doc();
    await evaluate(`${STORE()}.select(['${first.id}'])`);
    await settle();
    await drag(await rightPoint(first.id), await centerOf(second.id), 12, {
      hold: true,
    });
    const refused = await evaluate<{
      id: string;
      reason: string;
      drawn: string;
    } | null>(`(() => {
      const r = ${ED()}.getOverlay().connect?.refused;
      const el = document.querySelector('.drawsmith-refused');
      return r ? { id: r.id, reason: r.reason, drawn: el?.textContent ?? '' } : null;
    })()`);
    check(
      'dragging onto a refused node draws it refused with the host’s reason',
      refused?.id === second.id &&
        refused.reason === 'takes no input' &&
        refused.drawn === 'takes no input',
      JSON.stringify(refused)
    );
    await shot('connect-1-refused');
    await mouse('mouseReleased', await centerOf(second.id));
    await settle();
    check(
      'and dropping there changes nothing and says why',
      (await doc()) === before &&
        (await status()) === 'Not connected: takes no input',
      await status()
    );
    // Only the third node's left point is open; its body takes it.
    await evaluate(
      `${ED()}.setCanConnect(q => q.to.id !== '${third.id}' || q.to.port === 'left')`
    );
    await evaluate(`${STORE()}.select(['${first.id}'])`);
    await settle();
    await drag(await rightPoint(first.id), await centerOf(third.id), 12, {
      hold: true,
    });
    const offered = await evaluate<string[]>(
      `Array.from(document.querySelectorAll('.drawsmith-connect circle[data-drawsmith-port-node="${third.id}"]'), c => c.getAttribute('data-drawsmith-port'))`
    );
    await mouse('mouseReleased', await centerOf(third.id));
    await settle();
    const made = (JSON.parse(await doc()) as DiagramDoc).edges.find(
      e => e.from === first.id && e.to === third.id && e.toPort === 'left'
    );
    check(
      'only the points canConnect allows are offered, and a drop on the body takes one',
      offered.join() === 'left' && made !== undefined,
      `offered ${offered.join()}`
    );
    // Alt+C is asked too.
    await evaluate(
      `${ED()}.setCanConnect(() => ({ allowed: false, reason: 'not today' })); ${STORE()}.select(['${first.id}', '${second.id}']); document.querySelector('.edit-canvas svg').focus()`
    );
    const edgesBefore = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    await key('c', 'KeyC', 67, ALT);
    check(
      'Alt+C asks canConnect and says its reason',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore &&
        (await status()) === 'Not connected: not today',
      await status()
    );
    await evaluate(`${ED()}.setCanConnect(undefined)`);
    await key('c', 'KeyC', 67, ALT);
    check(
      'without canConnect Alt+C connects them',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore + 1
    );

    // A hundred marks changed ten times a second on 200 nodes: no new
    // scene, no element added or removed, only the mark attribute written
    // on the items whose mark changed, and every frame under the bar.
    await chooseSample('services-200');
    check(
      'the 200-node sample is drawn for marks',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
        60_000
      )
    );
    await Bun.sleep(300);
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();
    await pace.sample(30);
    type MarkRun = {
      busy: number[];
      changes: number;
      attributes: number;
      other: string[];
      childList: number;
      sameScene: boolean;
      sameGeometry: boolean;
      drawn: number;
      expected: number;
    };
    let markRun: MarkRun | null = null;
    const marked = await holdFrames(pace, async () => {
      const r = await evaluate<MarkRun>(`new Promise(done => {
        const ed = ${ED()};
        const scene = ed.getScene();
        const geometry = ed.getGeometry();
        const ids = [...geometry.nodes.slice(0, 80).map(n => n.id), ...geometry.edges.slice(0, 20).map(e => e.id)];
        const words = ['waiting', 'running', 'done', 'failed', 'flowing'];
        const out = { busy: [], changes: 0, attributes: 0, other: [], childList: 0, sameScene: true, sameGeometry: true, drawn: 0, expected: 0 };
        const root = document.querySelector('.edit-canvas svg').parentElement;
        const watch = new MutationObserver(records => {
          for (const m of records)
            if (m.type === 'childList') out.childList++;
            else if (m.attributeName === 'data-drawsmith-mark') out.attributes++;
            else out.other.push(m.attributeName);
        });
        watch.observe(root, { subtree: true, childList: true, attributes: true });
        let frame = 0;
        let round = 0;
        const tick = () => {
          frame++;
          // Ten times a second at sixty frames.
          if (frame % 6 === 0) {
            const start = window.__frameStart || performance.now();
            round++;
            const next = {};
            ids.forEach((id, i) => { next[id] = words[(i + round) % words.length]; });
            ed.marks.set(next);
            out.changes++;
            const ch = new MessageChannel();
            ch.port1.onmessage = () => out.busy.push(performance.now() - start);
            ch.port2.postMessage(0);
          }
          if (round < 20) requestAnimationFrame(tick);
          else {
            watch.takeRecords();
            watch.disconnect();
            out.sameScene = ed.getScene() === scene;
            out.sameGeometry = ed.getGeometry() === geometry;
            out.drawn = document.querySelectorAll('.edit-canvas [data-drawsmith-mark]').length;
            const wanted = new Set(ids);
            out.expected = [...document.querySelectorAll('.edit-canvas [data-drawsmith-id]')].filter(g => wanted.has(g.dataset.drawsmithId)).length;
            ed.marks.set({});
            done(out);
          }
        };
        requestAnimationFrame(tick);
      })`);
      markRun = r;
      return { busy: r.busy, ok: true };
    });
    const mr = markRun as MarkRun | null;
    console.log(
      `     marks: ${mr?.changes} changes of 100 marks; ${mr?.attributes} attribute writes, ${mr?.childList} elements added or removed, ${mr?.other.length} other attributes; ${frameTimes(mr?.busy ?? [])}`
    );
    check(
      'changing a hundred marks ten times a second builds no new scene or layout',
      mr?.sameScene === true && mr.sameGeometry === true
    );
    check(
      'and only writes the mark on the items whose mark changed',
      mr !== null &&
        mr.childList === 0 &&
        mr.other.length === 0 &&
        mr.attributes > 0 &&
        mr.attributes <= mr.changes * (100 + 20),
      `${mr?.attributes} writes, ${mr?.childList} added or removed, other: ${mr?.other.slice(0, 5).join()}`
    );
    check(
      'with every frame under the bar (p95 at or under 16.7 ms)',
      marked.ok,
      marked.detail,
      { timing: marked.rest, starved: marked.starved }
    );
    check(
      'every marked item in the page carries its mark',
      (mr?.drawn ?? 0) > 0 && mr?.drawn === mr?.expected,
      `${mr?.drawn} of ${mr?.expected}`
    );
    check(
      'no console errors from canConnect and marks',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
