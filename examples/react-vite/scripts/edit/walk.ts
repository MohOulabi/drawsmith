// Selecting by keyboard.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/walk.ts                  (from examples/react-vite)
//   bun scripts/edit/walk.ts --engine webkit

import { join } from 'node:path';
import { ALT, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Selecting by keyboard. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    shotPair,
    ED,
    STORE,
    doc,
    state,
    geometry,
    ready,
    key,
    chooseSample,
    ORIGIN,
    check,
  } = page;

  // Selecting by keyboard: Alt with . and , steps through reading order,
  // Alt+Enter and Alt+Shift+Enter go into a frame and out, Alt+E follows
  // an edge, Shift adds, and Tab still leaves the canvas.
  console.log('\nselecting by keyboard');
  {
    const errorsBefore = errors.length;
    const canvasSel = '.edit-canvas svg';
    const selected = async () => (await state()).selection;
    const said = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    const walkKey = async (
      k: string,
      code: string,
      vk: number,
      mods = 0
    ): Promise<string[]> => {
      await key(k, code, vk, ALT | mods);
      return selected();
    };
    const next = (mods = 0) => walkKey('.', 'Period', 190, mods);
    const inside = () => walkKey('Enter', 'Enter', 13);
    const outside = () => walkKey('Enter', 'Enter', 13, SHIFT);
    const follow = () => walkKey('e', 'KeyE', 69);
    /** The focus ring's box on screen, or null when none is drawn. */
    const ring = () =>
      evaluate<Rect | null>(
        `(() => { const r = document.querySelector('${canvasSel} .drawsmith-focus')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; })()`
      );

    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for walking', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await evaluate(`${ED()}.viewport.fit(); ${STORE()}.clearSelection()`);
    await evaluate(`document.querySelector('${canvasSel}').focus()`);
    await settle();
    const d = JSON.parse(await doc()) as DiagramDoc;
    const frames = new Set((d.groups ?? []).map(g => g.id));
    const parent = (id: string) => d.nodes.find(n => n.id === id)?.group;

    const first = await next();
    check(
      'from nothing selected, Alt+. selects the first element, a frame',
      first.length === 1 &&
        frames.has(first[0] ?? '') &&
        /1/.test(await said()),
      `${first.join(' ')}: ${await said()}`
    );
    check(
      'with a focus ring round it',
      (await ring()) !== null &&
        (await evaluate<boolean>(
          `document.activeElement === document.querySelector('${canvasSel}')`
        ))
    );

    // On through the top level to an edge between frames.
    let edge: string | undefined;
    for (let i = 0; i < 12 && edge === undefined; i++)
      edge = (await next()).find(id => d.edges.some(e => e.id === id));
    check(
      'Alt+. walks on through the top level to an edge',
      edge !== undefined && (await ring()) !== null,
      edge ?? (await selected()).join(' ')
    );
    await Bun.sleep(300);
    await shotPair('walk-1-edge');

    // Into the Edge frame and out again.
    let at: string[] = await selected();
    for (let i = 0; i < 12 && at[0] !== 'Edge'; i++) at = await next();
    const member = await inside();
    check(
      'Alt+Enter on a frame selects its first member',
      at[0] === 'Edge' &&
        member.length === 1 &&
        parent(member[0] ?? '') === 'Edge',
      `${at.join(' ')} -> ${member.join(' ')}`
    );
    await Bun.sleep(300);
    await shotPair('walk-2-inside-frame');
    const sibling = await next();
    check(
      'Alt+. walks on among the frame’s members',
      sibling.length === 1 &&
        sibling[0] !== member[0] &&
        (parent(sibling[0] ?? '') === 'Edge' ||
          d.edges.some(
            e =>
              e.id === sibling[0] &&
              parent(e.from) === 'Edge' &&
              parent(e.to) === 'Edge'
          )),
      sibling.join(' ')
    );
    check(
      'and Alt+Shift+Enter goes back out to the frame',
      (await outside()).join(' ') === 'Edge'
    );

    // Along edges: from a node to the node at the other end of one of
    // its edges, the next edge each time.
    const from = (await inside())[0] ?? '';
    const reached = await follow();
    const ends = d.edges
      .filter(e => e.from === from || e.to === from)
      .map(e => (e.from === from ? e.to : e.from));
    check(
      'Alt+E follows an edge to the node at its other end',
      reached.length === 1 && ends.includes(reached[0] ?? ''),
      `${from} -> ${reached.join(' ')} (ends ${ends.join(' ')})`
    );
    const further = await follow();
    const onward = d.edges
      .filter(e => e.from === reached[0] || e.to === reached[0])
      .map(e => (e.from === reached[0] ? e.to : e.from));
    check(
      'and again from there',
      further.length === 1 && onward.includes(further[0] ?? ''),
      `${reached.join(' ')} -> ${further.join(' ')}`
    );
    await Bun.sleep(300);
    await shotPair('walk-3-followed');

    // Adding the next elements to the selection.
    const base = further[0] ?? '';
    await next(SHIFT);
    const grown = await next(SHIFT);
    check(
      'Alt+Shift+. adds the next element to the selection, twice',
      grown.length === 3 && grown[0] === base,
      grown.join(' ')
    );
    check(
      'the status region says the selection',
      /3|selected/.test(await said()),
      await said()
    );

    // Escape, then from nothing again; then out of the walk by Tab.
    await key('Escape', 'Escape', 27);
    check(
      'after Escape, Alt+. starts again at the first element',
      (await next()).join(' ') === first.join(' ')
    );
    await key('Tab', 'Tab', 9);
    check(
      'Tab still leaves the canvas',
      !(await evaluate<boolean>(
        `document.activeElement === document.querySelector('${canvasSel}')`
      ))
    );

    // Out of view: zoomed in on one corner, a walk brings what it reaches
    // into view.
    await evaluate(`document.querySelector('${canvasSel}').focus()`);
    await evaluate(
      `(() => { const v = ${ED()}.viewport; v.set({ x: 0, y: 0, zoom: 2.5 }); })()`
    );
    await settle();
    let shown = true;
    for (let i = 0; i < 6; i++) {
      const sel = (await next())[0] ?? '';
      await Bun.sleep(350);
      const g = await geometry();
      const box =
        g.nodes.find(n => n.id === sel) ?? g.groups.find(n => n.id === sel);
      const view = await evaluate<{
        x: number;
        y: number;
        w: number;
        h: number;
      }>(`${ED()}.viewport.visibleRect()`);
      if (
        box &&
        box.w < view.w &&
        box.h < view.h &&
        (box.x < view.x - 1 ||
          box.y < view.y - 1 ||
          box.x + box.w > view.x + view.w + 1 ||
          box.y + box.h > view.y + view.h + 1)
      )
        shown = false;
    }
    check('a walk brings what it reaches into view', shown);

    // Far away, merged: the ring still shows where the selection is.
    await chooseSample('large');
    const big = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
      120_000
    );
    if (big) {
      await Bun.sleep(500);
      const gl = await geometry();
      const node = gl.nodes[1000];
      const zoom = 3 / 56;
      if (node)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('${canvasSel}').getBoundingClientRect(); v.set({ x: r.width / 2 - ${node.x + node.w / 2} * ${zoom}, y: r.height / 2 - ${node.y + node.h / 2} * ${zoom}, zoom: ${zoom} }); })()`
        );
      await evaluate(
        `${STORE()}.select(['${node?.id}']); document.querySelector('${canvasSel}').focus()`
      );
      await settle();
      // Right along the row: an edge, then the next node.
      const steps: string[] = [];
      let right: string[] = [];
      for (let i = 0; i < 4; i++) {
        right = await walkKey('ArrowRight', 'ArrowRight', 39);
        steps.push(right.join(' '));
        if (gl.nodes.some(n => n.id === right[0])) break;
      }
      await Bun.sleep(350);
      const r = await ring();
      check(
        'far away, with nodes merged, Alt+→ moves on and a ring 14 px or more across shows where',
        (await evaluate<string | null>(
          `document.querySelector('${canvasSel}').getAttribute('data-drawsmith-far')`
        )) === '2' &&
          right.length === 1 &&
          right[0] !== node?.id &&
          gl.nodes.some(n => n.id === right[0]) &&
          r !== null &&
          r.w >= 14 &&
          r.h >= 14,
        `${steps.join(' -> ')}, ring ${JSON.stringify(r)}`
      );
      await shotPair('walk-4-far');
    } else check('the 2,000-node sample is drawn for walking', false);

    // A mind map region on a free canvas is walked as a tree, and stepped
    // out of to the canvas.
    {
      const mixed = (await Bun.file(
        join(import.meta.dir, 'regions.json')
      ).json()) as DiagramDoc;
      await evaluate(`${STORE()}.load(${JSON.stringify(mixed)})`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.regions?.length === 2`
      );
      await evaluate(`${ED()}.viewport.fit(); ${STORE()}.select(['map'])`);
      await evaluate(`document.querySelector('${canvasSel}').focus()`);
      await settle();
      const steps: string[] = [];
      const root = await inside();
      steps.push(root.join(' '));
      const rootSaid = await said();
      for (let i = 0; i < 4; i++) steps.push((await next()).join(' '));
      check(
        'Alt+Enter on a mind map region selects its root, said with the region',
        root.join(' ') === 'plan' && rootSaid === 'Launch plan, in Mind map',
        `${root.join(' ')}: ${rootSaid}`
      );
      check(
        'Alt+. walks the region as a tree: each branch, then the topic it leads to',
        steps.join(',') === 'plan,b1,goals,b3,q1',
        steps.join(' -> ')
      );
      const up = await outside();
      const upSaid = await said();
      const canvas = await outside();
      check(
        'Alt+Shift+Enter goes from a topic to the region, then to the canvas',
        up.join(' ') === 'map' &&
          upSaid === 'Mind map selected' &&
          canvas.length === 0,
        `${up.join(' ')} (${upSaid}), then ${canvas.join(' ') || 'nothing'}`
      );
      await shotPair('walk-5-region');
    }

    check(
      'no console errors from selecting by keyboard',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
