// Backdrops: a large node sent behind the lines.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/backdrop.ts                  (from examples/react-vite)
//   bun scripts/edit/backdrop.ts --engine webkit

import { ALT, CTRL, SHIFT } from '@drawsmith/checks/browser';
import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Backdrops: a large node sent behind the lines. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shot,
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
    shotBoth,
    key,
    chooseSample,
    pace,
    timeDrag,
    pictures,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Backdrops: a large node over the whole diagram, sent behind the lines.
  // Every line and label is drawn above it and stays readable, a click on
  // a line over it takes the line, dragging it does not lift it over the
  // lines, a drop on its body makes no line, Tidy up and Auto layout leave
  // it where it is, each step undoes on its own, and a drag over it still
  // holds the frame bar.
  console.log('\nbackdrops');
  {
    const errorsBefore = errors.length;
    await browser.setScreen({
      width: 1400,
      height: 900,
      scale: 1,
      mobile: false,
    });
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    await evaluate('document.fonts.ready.then(() => true)');
    await chooseSample('checkout');
    check(
      'the checkout sample is drawn for backdrops',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().edges.length > 3`
      )
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(400);
    await settle();
    const base = await geometry();
    const b = base.bounds;
    const SHEET = {
      id: 'sheet',
      label: 'Sheet',
      x: Math.round(b.x - 40),
      y: Math.round(b.y - 40),
      w: Math.round(b.w + 80),
      h: Math.round(b.h + 80),
    };
    const perform = (name: string, args: object = {}) =>
      evaluate<boolean>(
        `${ED()}.perform({ type: 'command', name: '${name}', args: ${JSON.stringify(args)} })`
      );
    /** Ids of the scene's items as painted, `part:id`. */
    const painted = () =>
      evaluate<string[]>(
        `${ED()}.getScene().items.filter(i => i.id !== undefined).map(i => i.part + ':' + i.id)`
      );
    /** What a person sees at each edge label's middle: the id of the
     *  element drawn topmost there. */
    const atLabels = () =>
      evaluate<(string | null)[]>(`(() => {
        const ed = ${ED()};
        return ed.getGeometry().edges.filter(e => e.label).map(e => {
          const l = e.label;
          const p = ed.viewport.toClient(l.x + l.w / 2, l.y + l.h / 2);
          return document.elementFromPoint(p.x, p.y)?.closest('[data-drawsmith-kind]')?.getAttribute('data-drawsmith-id') ?? null;
        });
      })()`);

    // By the menu and then by key: a large rectangle
    // over the sample; Send to back leaves it over the lines; Send to back
    // again, now reading "Send behind lines", sends it behind them and
    // says so; Bring forward, reading "Bring in front of lines", brings it
    // in front again.
    const FMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const TO_BACK = FMOD === 4 ? ALT | FMOD : SHIFT | FMOD;
    const sheetCorner = () =>
      toScreen({ x: SHEET.x + 12, y: SHEET.y + SHEET.h - 12 });
    /** The words of the context menu's rows, opened on the sheet. */
    const menuRows = async (): Promise<string[]> => {
      const at = await sheetCorner();
      await mouse('mouseMoved', at);
      await mouse('mousePressed', at, 0, false, { button: 'right' });
      await mouse('mouseReleased', at, 0, false, { button: 'right' });
      await need("!!document.querySelector('.edit-menu')");
      return evaluate<string[]>(
        "[...document.querySelectorAll('.edit-menu button')].map(b => b.textContent.trim())"
      );
    };
    const choose = (words: string) =>
      evaluate<boolean>(`(() => {
        const b = [...document.querySelectorAll('.edit-menu button')].find(b => b.textContent.trim() === ${JSON.stringify(words)});
        if (!b || b.disabled) return false;
        b.click();
        return true;
      })()`);
    const over = async () => {
      const now = await painted();
      return (
        now.indexOf('node:sheet') >
        now.findLastIndex(p => p.startsWith('edge:'))
      );
    };
    const sheetBehind = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet')
        ?.backdrop === true;
    const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
    await perform('addNode', { node: SHEET });
    await settle();
    const firstRows = await menuRows();
    const chose = await choose('Send all the way to back');
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: Send to back leaves the large node over the lines (as reported)',
      firstRows.includes('Send all the way to back') && chose && (await over()),
      firstRows.join(' | ')
    );
    await shotBoth('backdrop-1-sent-to-back');
    if (pictures) await shotPair('backdrop-1-sent-to-back');
    const edgeRows = await menuRows();
    await shot('backdrop-menu-at-the-edge');
    const crossed = await choose('Send behind lines');
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: at the back, the row reads "Send behind lines" and sends it behind them, said once',
      edgeRows.includes('Send behind lines') &&
        !edgeRows.includes('Send all the way to back') &&
        crossed &&
        (await sheetBehind()) &&
        !(await over()) &&
        (await said()) === 'Sent Sheet behind the lines',
      `${edgeRows.join(' | ')}; said ${await said()}`
    );
    const behindRows = await menuRows();
    await shot('backdrop-menu-after-crossing');
    const broughtBack = await choose('Bring in front of lines');
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: behind the lines, Bring forward reads "Bring in front of lines" and brings it in front',
      behindRows.includes('Bring in front of lines') &&
        broughtBack &&
        !(await sheetBehind()) &&
        (await over()) &&
        (await said()) === 'Brought Sheet in front of the lines',
      behindRows.join(' | ')
    );
    // By key, from the start again: the sheet just added, in front,
    // selected and the canvas focused.
    for (let i = 0; i < 3; i++) await evaluate(`${STORE()}.undo()`);
    await need(`${ED()}.getStatus() === 'ok'`);
    await evaluate(`${STORE()}.select(['sheet'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    const bracket = (front: boolean, mods: number) =>
      key(
        front ? ']' : '[',
        front ? 'BracketRight' : 'BracketLeft',
        front ? 221 : 219,
        mods
      );
    await bracket(false, TO_BACK);
    await need(`${ED()}.getStatus() === 'ok'`);
    const keyedOver = (await over()) && !(await sheetBehind());
    await bracket(false, TO_BACK);
    await need(`${ED()}.getStatus() === 'ok'`);
    const keyedBehind =
      (await sheetBehind()) &&
      !(await over()) &&
      (await said()) === 'Sent Sheet behind the lines';
    await bracket(true, FMOD);
    await need(`${ED()}.getStatus() === 'ok'`);
    const keyedFront = !(await sheetBehind()) && (await over());
    check(
      'by key: Send to back keeps it over the lines, again sends it behind them, Bring forward brings it back',
      keyedOver && keyedBehind && keyedFront,
      `${keyedOver} ${keyedBehind} ${keyedFront}`
    );
    // Behind the lines again for what follows.
    await bracket(false, FMOD);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by key: Send backward at the back sends it behind',
      await sheetBehind()
    );
    const order = await painted();
    const sheetAt = order.indexOf('node:sheet');
    check(
      'sent behind the lines, every line and label is painted above it',
      sheetAt >= 0 &&
        order.every((p, i) => !(p.startsWith('edge') && i < sheetAt)) &&
        order.filter(p => p.startsWith('edge-label:')).length > 0,
      order.slice(0, 6).join(' ')
    );
    const seen = await atLabels();
    check(
      'each edge label is what shows at its middle, not the backdrop',
      seen.length > 0 && seen.every(id => id !== null && id !== 'sheet'),
      seen.join(', ')
    );
    const backings = await evaluate<string[]>(
      `${ED()}.getScene().items.filter(i => i.part === 'edge-label').map(i => i.elements[0].fill)`
    );
    check(
      'labels on it are backed by its fill, so they read on it',
      backings.length > 0 &&
        backings.every(f => f === 'var(--drawsmith-slate-soft)'),
      [...new Set(backings)].join(', ')
    );
    await shotBoth('backdrop-2-behind-lines');
    if (pictures) await shotPair('backdrop-2-behind-lines');
    // Close, where the labels can be read.
    const label = (await geometry()).edges.find(e => e.label)?.label;
    if (label) {
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${label.x + label.w / 2}, y: r.height / 2 - ${label.y + label.h / 2}, zoom: 1.2 }); })()`
      );
      await shotBoth('backdrop-2-behind-lines-close');
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(400);
      await settle();
    }

    // A click on a line over it takes the line.
    const line = await evaluate<Point | null>(`(() => {
      const ed = ${ED()};
      for (const e of ed.getGeometry().edges)
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1], b = e.points[i];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 80) continue;
          const q = ed.viewport.toClient((a.x + b.x) / 2, (a.y + b.y) / 2);
          return { x: q.x, y: q.y, id: e.id };
        }
      return null;
    })()`);
    if (line) {
      await click(line);
      check(
        'a click on a line over the backdrop selects the line',
        (await state()).selection.join() ===
          (line as Point & { id: string }).id,
        (await state()).selection.join()
      );
      await click({ x: line.x + 2, y: line.y + 3 });
      check(
        'and so does a click just beside it, within reach',
        (await state()).selection.join() === (line as Point & { id: string }).id
      );
    }

    // Dragging it moves it, beneath the lines.
    const undoDepth = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const stepsBefore = await undoDepth();
    const corner = await toScreen({ x: SHEET.x + 12, y: SHEET.y + 12 });
    const dropAt = await toScreen({ x: SHEET.x + 42, y: SHEET.y + 32 });
    let liftedOver = false;
    await drag(corner, dropAt, 8, {
      modifiers: EXACT,
      each: async () => {
        const now = await painted();
        const at = now.indexOf('node:sheet');
        if (now.some((p, i) => p.startsWith('edge') && i < at))
          liftedOver = true;
      },
    });
    const movedSheet = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'sheet'
    );
    check(
      'dragging the backdrop moves it',
      // Within a unit: the drop is a screen pixel, at a zoom under 1.
      Math.abs((movedSheet?.x ?? 0) - SHEET.x - 30) <= 1 &&
        Math.abs((movedSheet?.y ?? 0) - SHEET.y - 20) <= 1,
      `from ${SHEET.x}, ${SHEET.y} to ${movedSheet?.x}, ${movedSheet?.y}`
    );
    check('while it is dragged it stays beneath the lines', !liftedOver);
    await evaluate(`${STORE()}.undo()`);
    await need(`${ED()}.getStatus() === 'ok'`);
    check(
      'one undo puts it back',
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet')
        ?.x === SHEET.x && (await undoDepth()) === stepsBefore
    );

    // A line dropped on its body joins nothing.
    const g1 = await geometry();
    const first = g1.nodes.find(n => n.id !== 'sheet') as Rect & { id: string };
    const edgesBefore = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    await mouse(
      'mouseMoved',
      await toScreen({ x: first.x + first.w / 2, y: first.y + first.h / 2 })
    );
    await settle();
    const port = await evaluate<Point | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(q => q.id === ${JSON.stringify(first.id)}); return p ? { x: p.x, y: p.y } : null; })()`
    );
    const from = await toScreen(
      port ?? { x: first.x + first.w / 2, y: first.y - 20 }
    );
    await drag(
      from,
      await toScreen({ x: SHEET.x + 20, y: SHEET.y + SHEET.h - 20 }),
      8
    );
    check(
      'a line dropped on the backdrop body makes no line',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore
    );

    // Tidy up and Auto layout leave it where it is, the diagram over it.
    const sheetOf = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet');
    const inside = (g: Geometry) => {
      const s = g.nodes.find(n => n.id === 'sheet') as Rect;
      return g.nodes
        .filter(n => n.id !== 'sheet')
        .every(
          n =>
            n.x >= s.x &&
            n.y >= s.y &&
            n.x + n.w <= s.x + s.w &&
            n.y + n.h <= s.y + s.h
        );
    };
    await evaluate(`(() => {
      const s = ${STORE()};
      const nodes = s.getState().doc.nodes.filter(n => n.id !== 'sheet' && n.x !== undefined);
      s.apply(nodes.filter((_, i) => i % 2 === 0).map(n => ({ op: 'update', id: n.id, set: { x: n.x + 6, y: n.y - 5 } })), { source: 'user' });
    })()`);
    await need(`${ED()}.getStatus() === 'ok'`);
    const tidySteps = await undoDepth();
    await perform('tidy');
    await settle();
    check(
      'Tidy up leaves the backdrop where it is',
      JSON.stringify(await sheetOf()) ===
        JSON.stringify({ ...SHEET, backdrop: true })
    );
    await evaluate(`${STORE()}.undo()`);
    check('Tidy up undoes as one step', (await undoDepth()) === tidySteps);
    await perform('autoLayout');
    await need(`!${ED()}.isBusy()`, 20_000);
    await Bun.sleep(450);
    await settle();
    const laid = await geometry();
    check(
      'Auto layout leaves the backdrop where it is',
      JSON.stringify(await sheetOf()) ===
        JSON.stringify({ ...SHEET, backdrop: true })
    );
    check('and the diagram is laid out over it', inside(laid));
    await shotBoth('backdrop-3-auto-layout');
    await evaluate(`${STORE()}.undo()`);
    check('Auto layout undoes as one step', (await undoDepth()) === tidySteps);

    // Undo gives back each step: the nudge, then behind the lines, then
    // in front again.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await need(`${ED()}.getStatus() === 'ok'`);
    const front = await painted();
    check(
      'undoing the send behind the lines puts it over the lines again',
      (await sheetOf())?.backdrop === undefined &&
        front.indexOf('node:sheet') >
          front.findLastIndex(p => p.startsWith('edge'))
    );
    await evaluate(`${STORE()}.redo()`);
    await need(`${ED()}.getStatus() === 'ok'`);

    // A drag over a backdrop still holds the frame bar.
    await chooseSample('services-200');
    const big = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    if (big) {
      const g = await geometry();
      await perform('addNode', {
        node: {
          id: 'sheet',
          x: Math.round(g.bounds.x - 40),
          y: Math.round(g.bounds.y - 40),
          w: Math.round(g.bounds.w + 80),
          h: Math.round(g.bounds.h + 80),
          backdrop: true,
        },
      });
      await need(`${ED()}.getStatus() === 'ok'`);
      await Bun.sleep(300);
      await evaluate(`${ED()}.viewport.zoomTo(1)`);
      const target = g.nodes.find(n => n.id === 's4_10') as Rect;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${target.x + target.w / 2}, y: r.height / 2 - ${target.y + target.h / 2}, zoom: 1 }); })()`
      );
      await settle();
      await pace.sample(30);
      const t = await holdFrames(pace, async () => {
        const r = await timeDrag(
          '200 nodes over a backdrop, dragging s4_10',
          's4_10'
        );
        return { busy: r.busy };
      });
      check(
        '60 frames a second dragging a node over a backdrop at 200 nodes (p95 at or under 16.7 ms)',
        t.ok,
        t.detail,
        { timing: t.rest, starved: t.starved }
      );
    }
    check(
      'no console errors from backdrops',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
