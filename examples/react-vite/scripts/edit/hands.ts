// The hands people bring from draw.io, Figma and tldraw.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/hands.ts                  (from examples/react-vite)
//   bun scripts/edit/hands.ts --engine webkit

import { ALT, CTRL, type Finger, SHIFT } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** The hands people bring from draw.io, Figma and tldraw. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shotPair,
    ED,
    STORE,
    doc,
    state,
    geometry,
    ready,
    toScreen,
    mouse,
    click,
    drag,
    key,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // The hands people bring from draw.io, Figma and tldraw: each modifier's
  // meaning on each gesture (and the old meanings gone), copies by Alt and
  // drag, Shift keeping to an axis, the rectangle taking the nodes it
  // touches and the lines inside it and, with Alt, every line it touches
  // too, selecting beneath, a step in paint order passing
  // only what overlaps, the small commands, a frame's body, and what was
  // found by hand.
  console.log('\nthe hands people bring');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    /* x lies under a's right part and over nothing else; b is a little
       lower than a, so a drag of a along snaps into line with it; F holds
       c and d with room in its body beside the line between them; G is a
       frame with bounds of its own that holds g. */
    const HANDS: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [
        { id: 'F', label: 'Frame' },
        { id: 'G', label: 'Sized', x: 700, y: 300, w: 300, h: 260 },
      ],
      nodes: [
        { id: 'x', label: 'Under', x: 60, y: 20, w: 160, h: 80 },
        { id: 'b', label: 'Beta', x: 340, y: 6, w: 120, h: 60 },
        { id: 'a', label: 'Alpha', x: 0, y: 0, w: 120, h: 60 },
        { id: 'c', label: 'Gamma', x: 0, y: 300, w: 120, h: 60, group: 'F' },
        { id: 'd', label: 'Delta', x: 0, y: 520, w: 120, h: 60, group: 'F' },
        { id: 'g', label: 'Inside', x: 760, y: 380, w: 120, h: 60, group: 'G' },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'cd', from: 'c', to: 'd' },
      ],
    };
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(HANDS)})`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.set({ x: 160, y: 120, zoom: 1 })`);
      await settle();
    };
    await load();
    const start = await doc();
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const count = async () => (await current()).nodes.length;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const selected = async () => (await state()).selection;
    /** Undoes, and waits for the picture to be drawn from the document. */
    const undo = async () => {
      await evaluate(`${STORE()}.undo()`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${STORE()}.getState().doc.nodes.length && ${STORE()}.getState().doc.nodes.every(n => { const b = ${ED()}.getGeometry().nodes.find(g => g.id === n.id); return b && b.x === n.x && b.y === n.y; })`
      );
      await settle();
    };
    /** The point of the canvas `p` (canvas units) on screen. */
    const at = (p: Point) => toScreen(p);
    const middleOf = async (id: string) => {
      const g = await geometry();
      const b =
        g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
      if (!b) throw new Error(`no box ${id}`);
      return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    };
    /** Lets go of every modifier: the driver keeps one given with the
     *  pointer held until an input without it. */
    const unhold = async (p: Point) => {
      await mouse('mouseMoved', p, 0);
      await settle();
    };

    // Each modifier on a move: nothing snaps into line, Cmd puts it
    // exactly, Alt no longer turns snapping off but copies.
    const a0 = await at(await middleOf('a'));
    await drag(a0, { x: a0.x + 40, y: a0.y + 3 }, 8);
    check(
      'a plain drag snaps into line with what is drawn',
      (await nodeOf('a'))?.y === 6,
      JSON.stringify(await nodeOf('a'))
    );
    await undo();
    await drag(a0, { x: a0.x + 40, y: a0.y + 3 }, 8, { modifiers: EXACT });
    await unhold(a0);
    const exact = await nodeOf('a');
    check(
      'Cmd (Ctrl elsewhere) puts it exactly where the pointer took it',
      exact?.x === 40 && exact.y === 3,
      JSON.stringify(exact)
    );
    await undo();

    // Copies by Alt and drag, the picture showing them as they move.
    const stepsBefore = await steps();
    const to = { x: a0.x, y: a0.y + 200 };
    await drag(a0, to, 12, { modifiers: ALT | EXACT, hold: true });
    const shown = await until(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    await mouse('mouseMoved', to, ALT | EXACT, true);
    await settle();
    await shotPair('hands-clone-in-progress');
    const midClone = await current();
    await mouse('mouseReleased', to, ALT | EXACT);
    await settle();
    await unhold(to);
    const cloned = await current();
    const copy = cloned.nodes.find(n => !HANDS.nodes.some(m => m.id === n.id));
    check(
      'Alt and drag leaves the original where it was and moves a copy, drawn while it moves',
      shown &&
        midClone.nodes.length === HANDS.nodes.length + 1 &&
        cloned.nodes.find(n => n.id === 'a')?.y === 0 &&
        copy?.x === 0 &&
        copy.y === 200 &&
        copy.label === 'Alpha',
      JSON.stringify(copy)
    );
    check(
      'and the copy is one undo step, which undo takes back whole',
      (await steps()) === stepsBefore + 1
    );
    await undo();
    check('undone, the document is as it was', (await doc()) === start);

    await drag(a0, to, 12, { modifiers: ALT, hold: true });
    await need(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    await key('Escape', 'Escape', 27, ALT);
    await mouse('mouseReleased', to, ALT);
    await settle();
    await unhold(to);
    check(
      'Escape during an Alt drag takes everything back, the copy too',
      (await doc()) === start && (await steps()) === stepsBefore,
      `${await count()} nodes, ${await steps()} steps`
    );

    await drag(a0, to, 12, { modifiers: ALT | EXACT, hold: true });
    await need(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    // Alt let go mid-drag: the next input comes without it.
    await mouse('mouseMoved', to, EXACT, true);
    await settle();
    const withoutAlt = await count();
    await mouse('mouseReleased', to, EXACT);
    await settle();
    await unhold(to);
    check(
      'letting go of Alt mid-drag takes the copy back and moves the original',
      withoutAlt === HANDS.nodes.length &&
        (await count()) === HANDS.nodes.length &&
        (await nodeOf('a'))?.y === 200 &&
        (await steps()) === stepsBefore + 1,
      `${withoutAlt} nodes mid-drag, a at ${JSON.stringify(await nodeOf('a'))}`
    );
    await undo();

    // Shift keeps a move to one axis.
    await drag(a0, { x: a0.x + 150, y: a0.y + 30 }, 10, {
      modifiers: SHIFT | EXACT,
    });
    await unhold(a0);
    const along = await nodeOf('a');
    check(
      'Shift keeps a move along the axis the pointer went further along',
      along?.x === 150 && along.y === 0,
      JSON.stringify(along)
    );
    await undo();
    await evaluate(`${STORE()}.clearSelection()`);

    // Cmd keeps what belongs where; without it a node leaves its frame.
    const c0 = await at(await middleOf('c'));
    await drag(c0, { x: c0.x + 500, y: c0.y - 180 }, 12, { modifiers: EXACT });
    await unhold(c0);
    const kept = (await nodeOf('c'))?.group;
    await undo();
    await drag(c0, { x: c0.x + 500, y: c0.y - 180 }, 12);
    const left = (await nodeOf('c'))?.group;
    check(
      'with Cmd a node dragged out of its frame stays in it, and without it leaves',
      kept === 'F' && left === undefined,
      `${kept} then ${left}`
    );
    await undo();

    // Resizing: Alt from the centre, Cmd with no snapping.
    await evaluate(`${STORE()}.select(['a'])`);
    await settle();
    const handle = (h: string) =>
      evaluate<Point | null>(
        `(() => { const x = ${ED()}.getOverlay().handles.find(m => m.handle === '${h}'); return x ? { x: x.x, y: x.y } : null; })()`
      );
    const se = await handle('se');
    if (se) {
      const p = await at(se);
      await drag(p, { x: p.x + 20, y: p.y + 10 }, 8, { modifiers: ALT });
      await unhold(p);
      const grown = await nodeOf('a');
      check(
        'Alt on a resize handle sizes from the centre, and copies nothing',
        grown?.x === -20 &&
          grown.y === -10 &&
          grown.w === 160 &&
          grown.h === 80 &&
          (await count()) === HANDS.nodes.length,
        JSON.stringify(grown)
      );
      await undo();
      await drag(p, { x: p.x + 7, y: p.y + 3 }, 8, { modifiers: EXACT });
      await unhold(p);
      const sized = await nodeOf('a');
      check(
        'Cmd on a resize handle sizes exactly, with no snapping',
        sized?.w === 127 && sized.h === 63,
        JSON.stringify(sized)
      );
      await undo();
    } else check('a resize handle on the selected node', false);

    // An end moved with Cmd lands on no point; without it, on the point.
    await evaluate(`${STORE()}.select(['ab'])`);
    await settle();
    const end = await evaluate<Point | null>(
      `(() => { const e = ${ED()}.getOverlay().connect?.ends.find(e => e.end === 'to'); return e ? { x: e.x, y: e.y } : null; })()`
    );
    const g0 = (await geometry()).nodes.find(n => n.id === 'g');
    if (end && g0) {
      const from = await at(end);
      // Just above g's top, where its top point stands.
      const near = await at({ x: g0.x + g0.w / 2, y: g0.y - 18 });
      await drag(from, near, 14, { modifiers: EXACT });
      await unhold(near);
      const exactEnd = (await current()).edges.find(e => e.id === 'ab');
      await drag(from, near, 14);
      const snapped = (await current()).edges.find(e => e.id === 'ab');
      check(
        'an end moved with Cmd snaps to no point and lands on nothing; without it, on the point',
        exactEnd?.to === 'b' && snapped?.to === 'g' && snapped.toPort === 'top',
        `${exactEnd?.to}/${exactEnd?.toPort} then ${snapped?.to}/${snapped?.toPort}`
      );
      if (snapped?.to === 'g') await undo();
    } else check('end handles on the selected line', false);

    // A bend dragged with Alt copies nothing.
    await load();
    await evaluate(`${STORE()}.select(['ab'])`);
    await settle();
    const mid = await evaluate<Point | null>(
      `(() => { const b = ${ED()}.getOverlay().bends.find(b => b.middle); return b ? { x: b.x, y: b.y } : null; })()`
    );
    if (mid) {
      const p = await at(mid);
      // Away from the nodes, so the slid segment cannot fall in line.
      await drag(p, { x: p.x, y: p.y - 90 }, 10, { modifiers: ALT });
      await unhold(p);
      const bent = (await current()).edges.find(e => e.id === 'ab');
      check(
        'Alt on a bend handle copies nothing and bends the line',
        (await count()) === HANDS.nodes.length &&
          (bent?.waypoints?.length ?? 0) > 0,
        `${await count()} nodes, ${JSON.stringify(bent)}, handle at ${JSON.stringify(mid)}`
      );
      await undo();
    } else check('a middle handle on the selected line', false);

    // Placing with Cmd joins no frame.
    const body = async (): Promise<Point> => {
      const c = (await geometry()).nodes.find(n => n.id === 'c') as Rect;
      return at({ x: c.x + c.w + 8, y: c.y + c.h + 80 });
    };
    for (const [mods, want, words] of [
      [EXACT, undefined, 'with Cmd a node placed in a frame joins none'],
      [0, 'F', 'and without it joins the frame'],
    ] as const) {
      const before = (await current()).nodes.map(n => n.id);
      await evaluate(`${ED()}.place.arm({ label: 'New' })`);
      const p = await body();
      await mouse('mouseMoved', p, mods);
      await click(p, mods);
      await unhold(p);
      const made = (await current()).nodes.find(n => !before.includes(n.id));
      check(words, !!made && made.group === want, JSON.stringify(made));
      if (made) await undo();
    }

    // The rectangle takes the nodes it touches and the lines inside it,
    // and with Alt every line it touches too.
    await evaluate(`${STORE()}.clearSelection()`);
    const aBox = (await geometry()).nodes.find(n => n.id === 'a') as Rect;
    const bBox = (await geometry()).nodes.find(n => n.id === 'b') as Rect;
    await drag(
      await at({ x: aBox.x - 30, y: aBox.y - 40 }),
      await at({ x: bBox.x + bBox.w + 20, y: 120 }),
      10
    );
    const boxed = [...(await selected())].sort();
    check(
      'the selection rectangle takes the line wholly inside it',
      boxed.includes('ab') && boxed.includes('a') && boxed.includes('b'),
      boxed.join(' ')
    );
    // Over the tops of a and b, above x.
    const band = [
      await at({ x: aBox.x + 30, y: aBox.y - 40 }),
      await at({ x: bBox.x + 30, y: aBox.y + 8 }),
    ] as const;
    await drag(band[0], band[1], 10);
    const tops = [...(await selected())].sort();
    // Across the line between a and b, clear of every node.
    const gap = [
      await at({ x: 230, y: aBox.y - 40 }),
      await at({ x: bBox.x - 10, y: 120 }),
    ] as const;
    await drag(gap[0], gap[1], 10, { modifiers: ALT });
    await unhold(gap[1]);
    const crossed = [...(await selected())].sort();
    await drag(gap[0], gap[1], 10);
    check(
      'it takes the nodes it touches, a line only inside it, and with Alt a line it crosses',
      tops.join(' ') === 'a b' &&
        crossed.join(' ') === 'ab' &&
        (await selected()).length === 0,
      `${tops.join(' ')}; ${crossed.join(' ')} then ${(await selected()).join(' ')}`
    );

    // Select beneath, Shift and a click, a press on a line.
    const onBoth = await at({ x: 100, y: 40 });
    await click(onBoth);
    const top = (await selected()).join();
    await click(onBoth, ALT);
    const under = (await selected()).join();
    await click(onBoth, ALT);
    const round = (await selected()).join();
    await unhold(onBoth);
    check(
      'Alt and a click on the selected element selects the one beneath, going round',
      top === 'a' && under === 'x' && round === 'a',
      `${top} -> ${under} -> ${round}`
    );
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await click(await at(await middleOf('a')), SHIFT);
    await unhold(onBoth);
    check(
      'Shift and a click takes a selected element out of the selection',
      (await selected()).join() === 'b'
    );
    const line = (await geometry()).edges.find(e => e.id === 'ab')?.points;
    if (line && line.length >= 2) {
      // The middle of the longest stretch, clear of the nodes.
      let p0 = line[0] as Point;
      let p1 = line[1] as Point;
      for (let i = 1; i < line.length; i++) {
        const q0 = line[i - 1] as Point;
        const q1 = line[i] as Point;
        if (
          Math.hypot(q1.x - q0.x, q1.y - q0.y) >
          Math.hypot(p1.x - p0.x, p1.y - p0.y)
        ) {
          p0 = q0;
          p1 = q1;
        }
      }
      const on = await at({ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 });
      const before = await doc();
      await evaluate(`${STORE()}.select(['a'])`);
      await drag(on, { x: on.x + 40, y: on.y + 90 }, 10);
      check(
        'a press and drag on a line only selects it',
        (await selected()).join() === 'ab' && (await doc()) === before,
        `${(await selected()).join()} at ${JSON.stringify(on)}, changed ${(await doc()) !== before}`
      );
    }

    // One step in paint order passes the next element overlapped, and
    // only that.
    const order = async () => (await current()).nodes.map(n => n.id).join(' ');
    await evaluate(`${STORE()}.select(['x'])`);
    await key(']', 'BracketRight', 221, EXACT);
    const stepped = await order();
    await key(']', 'BracketRight', 221, EXACT);
    const again = await order();
    await key('[', 'BracketLeft', 219, EXACT);
    const back = await order();
    check(
      'Bring forward passes the element it overlaps, and the next press finds nothing more to pass',
      stepped === 'b a x c d g' && again === stepped && back === 'b x a c d g',
      `${stepped} | ${again} | ${back}`
    );
    await load();

    // The small commands.
    const perform = (action: string) =>
      evaluate<boolean>(`${ED()}.perform(${action})`);
    await evaluate(`${STORE()}.select(['ab'])`);
    await perform(`{ type: 'command', name: 'reverseEdge' }`);
    const reversed = (await current()).edges.find(e => e.id === 'ab');
    check(
      'Reverse line turns it round',
      reversed?.from === 'b' && reversed.to === 'a',
      JSON.stringify(reversed)
    );
    await undo();
    await evaluate(`${STORE()}.select(['x', 'a'])`);
    await perform(`{ type: 'command', name: 'matchSize' }`);
    const matched = await nodeOf('a');
    check(
      'Match size gives the others the first selected node’s size',
      matched?.w === 160 && matched.h === 80,
      JSON.stringify(matched)
    );
    await undo();
    await perform(
      `{ type: 'command', name: 'setWaypoints', args: { id: 'ab', waypoints: [{ x: 200, y: 160 }] } }`
    );
    await evaluate(`${STORE()}.select(['ab'])`);
    await key('R', 'KeyR', 82, ALT | SHIFT);
    check(
      'Alt+Shift+R clears the bends of the selected line',
      (await current()).edges.find(e => e.id === 'ab')?.waypoints === undefined
    );
    await load();
    await evaluate(`${STORE()}.select(['a'])`);
    const stepsAtResize = await steps();
    // Ctrl with an arrow, Alt+Shift on a Mac, where Cmd with one never
    // reaches the page.
    const GROW = process.platform === 'darwin' ? ALT | SHIFT : CTRL;
    for (let i = 0; i < 3; i++) await key('ArrowRight', 'ArrowRight', 39, GROW);
    await key('ArrowDown', 'ArrowDown', 40, GROW);
    await Bun.sleep(900);
    const keyed = await nodeOf('a');
    check(
      'Ctrl with an arrow (Alt+Shift on a Mac) grows the node by a unit a press, one undo step for the run',
      keyed?.w === 123 &&
        keyed.h === 61 &&
        (await steps()) === stepsAtResize + 1,
      `${JSON.stringify(keyed)}, ${(await steps()) - stepsAtResize} steps`
    );
    await undo();
    await evaluate(`${STORE()}.select(['a', 'ab', 'F'])`);
    await perform(`{ type: 'selectNodes' }`);
    const onlyNodes = (await selected()).join(' ');
    await perform(`{ type: 'selectEdges' }`);
    const onlyLines = (await selected()).join(' ');
    check(
      'select only nodes and only lines keep that kind of what is selected',
      onlyNodes === 'a c d' && onlyLines === 'cd',
      `${onlyNodes} | ${onlyLines}`
    );
    // Paste in place: page-made events, so no clipboard is touched.
    const inPlace = await evaluate<{ x: number; y: number }[]>(`(() => {
      ${STORE()}.select(['a']);
      const svg = document.querySelector('.edit-canvas svg');
      const data = new DataTransfer();
      const event = type =>
        new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
      svg.dispatchEvent(event('copy'));
      const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', shiftKey: true, bubbles: true, ...mod }));
      svg.dispatchEvent(event('paste'));
      svg.dispatchEvent(event('paste'));
      return ${STORE()}.getState().doc.nodes.slice(${HANDS.nodes.length}).map(n => ({ x: n.x, y: n.y }));
    })()`);
    check(
      'Shift+Mod+V pastes at the copied element’s own place, and a plain paste after it steps away',
      inPlace.length === 2 &&
        inPlace[0]?.x === 0 &&
        inPlace[0].y === 0 &&
        inPlace[1]?.x !== 0,
      JSON.stringify(inPlace)
    );
    await load();

    // A frame's body: a click selects the frame, a drag still draws the
    // rectangle, hover shows the frame, a double click is the canvas's.
    await evaluate(`${STORE()}.clearSelection()`);
    const inBody = await body();
    await mouse('mouseMoved', inBody);
    await settle();
    const hovered = await evaluate<string | null>(
      `${ED()}.getOverlay().hover?.id ?? null`
    );
    await click(inBody);
    const byBody = (await selected()).join();
    await shotPair('hands-frame-by-body');
    await click(inBody);
    const stillF = (await selected()).join();
    await evaluate(`${STORE()}.select(['a'])`);
    await click(inBody, SHIFT);
    const added = (await selected()).join(' ');
    await click(inBody, SHIFT);
    const takenOut = (await selected()).join(' ');
    await unhold(inBody);
    check(
      'a click on a frame’s body selects the frame, keeps it, and Shift adds or takes it out',
      hovered === 'F' &&
        byBody === 'F' &&
        stillF === 'F' &&
        added === 'a F' &&
        takenOut === 'a',
      `hover ${hovered}; ${byBody}, ${stillF}, ${added}, ${takenOut}`
    );
    const cBox = (await geometry()).nodes.find(n => n.id === 'c') as Rect;
    // From the body below c, round c, out past the frame's corner.
    await drag(inBody, await at({ x: cBox.x - 40, y: cBox.y - 60 }), 10);
    check(
      'a drag from a frame’s body draws the selection rectangle and boxes its member',
      (await selected()).join() === 'c' && (await doc()) === start,
      (await selected()).join()
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await mouse('mouseMoved', inBody);
    for (const clickCount of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, inBody, 0, false, { clickCount });
    await settle();
    check(
      'a double click on a frame’s body opens no field and selects the frame, as a click does',
      (await evaluate<unknown>(`${ED()}.getOverlay().field`)) === null &&
        (await selected()).join() === 'F'
    );
    // By finger: a tap takes the frame, and with it not selected a long
    // press then a drag draws the rectangle from inside it.
    let fingerId = 100;
    const finger = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: fingerId + i,
      }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    await evaluate(`${STORE()}.clearSelection()`);
    fingerId += 2;
    await finger('start', [inBody]);
    await finger('end', []);
    await settle();
    const tapped = (await selected()).join();
    // Selected, the frame's body would move it: the rectangle starts
    // from a frame that is not selected.
    await evaluate(`${STORE()}.clearSelection()`);
    await Bun.sleep(400);
    fingerId += 2;
    const fromIn = inBody;
    const toIn = await at({ x: cBox.x - 40, y: cBox.y - 60 });
    await finger('start', [fromIn]);
    await Bun.sleep(650);
    for (let i = 1; i <= 10; i++) {
      await finger('move', [
        {
          x: fromIn.x + ((toIn.x - fromIn.x) * i) / 10,
          y: fromIn.y + ((toIn.y - fromIn.y) * i) / 10,
        },
      ]);
      await Bun.sleep(16);
    }
    await finger('end', []);
    await settle();
    check(
      'by finger, a tap on a frame’s body selects it, and a long press on one that is not selected starts the rectangle',
      tapped === 'F' && (await selected()).join() === 'c',
      `${tapped} then ${(await selected()).join()}`
    );
    await mouse('mouseMoved', inBody);
    await settle();

    // Read-only: the body still selects, and nothing is copied.
    await load();
    await evaluate(`${STORE()}.setPolicy({ readOnly: true })`);
    await evaluate(`${STORE()}.clearSelection()`);
    await click(inBody);
    const roBody = (await selected()).join();
    await drag(a0, { x: a0.x, y: a0.y + 120 }, 8, { modifiers: ALT });
    await unhold(a0);
    check(
      'read-only, a frame’s body still selects it, and Alt and drag copies nothing',
      roBody === 'F' && (await doc()) === start
    );
    await evaluate(`${STORE()}.setPolicy({})`);
    await load();

    // Found by hand.
    // A frame of its own size that holds a node, made larger by a handle,
    // keeps that size after the next drawing.
    await evaluate(`${STORE()}.select(['G'])`);
    await settle();
    const gse = await handle('se');
    if (gse) {
      const p = await at(gse);
      await drag(p, { x: p.x + 80, y: p.y + 60 }, 10, { modifiers: EXACT });
      await unhold(p);
      const grown = (await current()).groups?.find(g => g.id === 'G');
      await evaluate(`${STORE()}.select(['g'])`);
      await key('ArrowLeft', 'ArrowLeft', 37);
      await Bun.sleep(900);
      await need(`${ED()}.getStatus() === 'ok'`);
      const after = (await geometry()).groups.find(g => g.id === 'G');
      check(
        'a frame with bounds that holds a node grows by its handles and keeps that size after the next drawing',
        grown?.w === 380 &&
          grown.h === 320 &&
          after?.w === 380 &&
          after.h === 320,
        `${JSON.stringify(grown)} then ${JSON.stringify(after)}`
      );
    } else check('handles on a frame with bounds of its own', false);
    await evaluate(`${STORE()}.select(['F'])`);
    await settle();
    check(
      'a frame fitted round what it holds has its handles too',
      (await handle('se')) !== null
    );
    await load();
    // A typed 0, 1, + or − with one node selected opens its text: the
    // zoom has its control.
    const typed: string[] = [];
    for (const [k, code, vk] of [
      ['1', 'Digit1', 49],
      ['0', 'Digit0', 48],
      ['+', 'Equal', 187],
      ['-', 'Minus', 189],
    ] as const) {
      await evaluate(`${STORE()}.select(['a'])`);
      const zoomBefore = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      await key(k, code, vk, k === '+' ? SHIFT : 0);
      const field = await evaluate<boolean>(
        `${ED()}.getOverlay().field !== null`
      );
      const zoomAfter = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      if (!field || zoomAfter !== zoomBefore)
        typed.push(`${k}: field ${field}, zoom ${zoomBefore} -> ${zoomAfter}`);
      await key('Escape', 'Escape', 27);
    }
    check(
      'a typed 0, 1, + or − with one node selected opens its text and leaves the zoom alone',
      typed.length === 0,
      typed.join('; ')
    );
    // Duplicating one selected line gives a second line between the same
    // nodes.
    await evaluate(`${STORE()}.select(['ab'])`);
    await key('d', 'KeyD', 68, EXACT);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const lines = (await current()).edges.filter(
      e => e.from === 'a' && e.to === 'b'
    );
    const paths = (await geometry()).edges.filter(e =>
      lines.some(l => l.id === e.id)
    );
    console.log(
      `     a duplicated line: ${lines.length} lines from a to b, drawn ${paths.length === 2 && JSON.stringify(paths[0]?.points) === JSON.stringify(paths[1]?.points) ? 'on the same route' : 'on routes of their own'}`
    );
    check(
      'Duplicate on one selected line gives a second line between the same nodes',
      lines.length === 2
    );
    await load();
    // Undo brings back the lines deleted with a node, in one step.
    await evaluate(`${STORE()}.select(['a'])`);
    await key('Delete', 'Delete', 46);
    const gone = (await current()).edges.length;
    await key('z', 'KeyZ', 90, EXACT);
    await need(`${ED()}.getStatus() === 'ok'`);
    check(
      'deleting a node takes its lines, and one undo brings both back',
      gone === 1 && (await doc()) === start,
      `${gone} lines left`
    );
    check(
      'no errors on the page',
      errors.length === errorsBefore,
      errors.slice(errorsBefore).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
