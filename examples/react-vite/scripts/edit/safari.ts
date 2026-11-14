// Where editors like this one have gone wrong in Safari.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/safari.ts                  (from examples/react-vite)
//   bun scripts/edit/safari.ts --engine webkit

import { ALT, CTRL, type Key, META, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_BINDINGS } from '@drawsmith/react/edit';
import { type EditPage, runAlone } from './page.ts';

/** Where editors like this one have gone wrong in Safari. */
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
    centerOf,
    mouse,
    click,
    drag,
    key,
    emptyPoint,
    ORIGIN,
    check,
    checks,
  } = page;

  // Where editors like this one have gone wrong in Safari: handles and the
  // grid across zooms, the browser's own context menu, a drag that leaves
  // the canvas or the window, cut, and chords the browser might take.
  console.log('\nhandles, the grid, menus, drags out and chords');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const canvasBox = () =>
      evaluate<{ x: number; y: number; w: number; h: number }>(
        "(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()"
      );
    const viewOn = async (id: string, zoom: number) => {
      const b = (await geometry()).nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${(b.x + b.w / 2) * zoom}, y: r.height / 2 - ${(b.y + b.h / 2) * zoom}, zoom: ${zoom} }); })()`
      );
      await settle();
    };

    // Handles are the same size on screen at every zoom.
    await evaluate(`${STORE()}.select(['ORD'])`);
    const sides: string[] = [];
    let handlesOk = true;
    for (const zoom of [0.5, 1, 2, 4]) {
      await viewOn('ORD', zoom);
      const r = await evaluate<{ n: number; w: number; h: number }>(
        "(() => { const hs = [...document.querySelectorAll('.edit-canvas .drawsmith-handles rect[data-drawsmith-handle]')]; const r = hs.map(h => h.getBoundingClientRect()); return { n: hs.length, w: Math.max(...r.map(b => b.width)), h: Math.max(...r.map(b => b.height)) }; })()"
      );
      sides.push(
        `${zoom * 100}%: ${r.n} of ${r.w.toFixed(2)} by ${r.h.toFixed(2)}`
      );
      handlesOk &&=
        r.n === 8 && Math.abs(r.w - 8) <= 0.5 && Math.abs(r.h - 8) <= 0.5;
      if (zoom === 1) await shotPair('selection-handles');
    }
    check(
      'the eight resize handles are 8 pixels on screen at 50%, 100%, 200% and 400%',
      handlesOk,
      sides.join('; ')
    );

    // The grid: lines a pixel wide, a cell apart and as strong at every
    // zoom where it is drawn at full strength. Read from the pixels shown,
    // along a row through the middle of a cell, over empty canvas.
    const SIZE = 40;
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'setGrid', args: { grid: 'lines' } }); ${ED()}.perform({ type: 'command', name: 'setGridSize', args: { size: ${SIZE} } })`
    );
    await need(
      `document.querySelector('.edit-canvas svg')?.dataset.drawsmithGrid === 'lines' && document.querySelector('.edit-canvas .drawsmith-grid pattern')?.getAttribute('width') === '${SIZE}'`
    );
    await evaluate(`${STORE()}.clearSelection()`);
    const lines: string[] = [];
    let gridOk = true;
    let strength = 0;
    for (const zoom of [0.5, 1, 2, 4]) {
      const box = await canvasBox();
      // A view whose top left corner is far from the drawing.
      await evaluate(
        `${ED()}.viewport.set({ x: ${box.w} + 4000 * ${zoom}, y: ${box.h} + 4000 * ${zoom}, zoom: ${zoom} })`
      );
      await settle();
      await Bun.sleep(50);
      const cell = SIZE * zoom;
      const row = await evaluate<{ x: number; y: number }>(
        `(() => { const ed = ${ED()}; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); const c = ed.viewport.toCanvas(r.left + 20, r.top + 20); const y = Math.floor(c.y / ${SIZE}) * ${SIZE} + ${SIZE}; const p = ed.viewport.toClient(c.x, y); return { x: Math.ceil(r.left + 20), y: Math.round(p.y) }; })()`
      );
      const width = Math.min(Math.floor(box.w) - 40, Math.round(cell * 6));
      const png = await browser.screenshot(
        { x: row.x, y: row.y, width, height: 1 },
        1
      );
      const read = await evaluate<{
        runs: number[];
        gaps: number[];
        peak: number;
      }>(
        `(async () => {
          const bytes = Uint8Array.from(atob(${JSON.stringify(Buffer.from(png).toString('base64'))}), c => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d');
          g.drawImage(bitmap, 0, 0);
          const d = g.getImageData(0, 0, bitmap.width, 1).data;
          const lum = [];
          for (let i = 0; i < d.length; i += 4) lum.push(d[i] + d[i + 1] + d[i + 2]);
          const bg = [...lum].sort((a, b) => a - b)[Math.floor(lum.length / 2)];
          const ink = lum.map(v => Math.abs(v - bg));
          const peak = Math.max(...ink);
          const runs = [], starts = [];
          for (let i = 0; i < ink.length; i++) {
            if (ink[i] <= peak / 3) continue;
            let j = i;
            while (j + 1 < ink.length && ink[j + 1] > peak / 3) j++;
            runs.push(j - i + 1);
            starts.push((i + j) / 2);
            i = j;
          }
          const gaps = starts.slice(1).map((s, k) => s - starts[k]);
          return { runs, gaps, peak };
        })()`
      );
      const wide = Math.max(...read.runs);
      const apart = read.gaps.length
        ? read.gaps.reduce((a, b) => a + b, 0) / read.gaps.length
        : Number.NaN;
      if (zoom === 1) strength = read.peak;
      lines.push(
        `${zoom * 100}%: ${read.runs.length} lines, widest ${wide} px, ${apart.toFixed(1)} px apart, strength ${read.peak}`
      );
      gridOk &&=
        read.runs.length >= 3 &&
        wide <= 2 &&
        Math.abs(apart - cell) <= 1 &&
        (strength === 0 || read.peak >= strength / 2);
      if (zoom === 2) await shotPair('grid');
    }
    check(
      'the grid draws lines one pixel wide (two at most where they fall between pixels), a cell apart and as strong, at 50%, 100%, 200% and 400%',
      gridOk,
      lines.join('; ')
    );
    await evaluate(`${STORE()}.undo(); ${STORE()}.undo()`);
    await need(
      `!document.querySelector('.edit-canvas svg')?.dataset.drawsmithGrid || document.querySelector('.edit-canvas svg').dataset.drawsmithGrid === 'none'`,
      3000
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();

    // The browser's own context menu stays shut whenever the editor opens
    // its own, by the pointer or by a key.
    await evaluate(`(() => {
      window.__menus = [];
      window.addEventListener('contextmenu', e => window.__menus.push(e.defaultPrevented));
    })()`);
    await evaluate(`${STORE()}.clearSelection()`);
    const on = await centerOf('ORD');
    await mouse('mouseMoved', on);
    await mouse('mousePressed', on, 0, false, { button: 'right' });
    await mouse('mouseReleased', on, 0, false, { button: 'right' });
    await settle();
    const byPointer = await evaluate<{ menu: boolean; events: boolean[] }>(
      `({ menu: !!${ED()}.getContextMenu() && !!document.querySelector('.edit-menu'), events: window.__menus.slice() })`
    );
    await shotPair('context-menu');
    check(
      "a right click opens the editor's menu, and the browser's own is kept shut",
      byPointer.menu &&
        byPointer.events.length >= 1 &&
        byPointer.events.every(Boolean),
      JSON.stringify(byPointer)
    );
    await key('Escape', 'Escape', 27);
    await evaluate(`${ED()}.closeContextMenu()`);
    await evaluate(`window.__menus = []; ${STORE()}.select(['ORD'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    const byKeys: string[] = [];
    let keysOk = true;
    for (const [name, k, mods] of [
      ['Shift+F10', { key: 'F10', code: 'F10', keyCode: 121 }, SHIFT],
      [
        'the ContextMenu key',
        { key: 'ContextMenu', code: 'ContextMenu', keyCode: 93 },
        0,
      ],
    ] as const) {
      await evaluate(
        "window.__menus = []; document.querySelector('.edit-canvas svg').focus()"
      );
      await browser.key('down', k, mods);
      await browser.key('up', k, mods);
      await settle();
      const r = await evaluate<{
        menu: boolean;
        input: string;
        selection: string;
        events: boolean[];
      }>(
        `({ menu: !!${ED()}.getContextMenu(), input: ${ED()}.getContextMenu()?.input ?? '', selection: [...${STORE()}.getState().selection].join(), events: window.__menus.slice() })`
      );
      byKeys.push(`${name}: ${JSON.stringify(r)}`);
      keysOk &&=
        r.menu &&
        r.input === 'keyboard' &&
        r.events.every(Boolean) &&
        r.selection === 'ORD';
      await evaluate(`${ED()}.closeContextMenu()`);
      await settle();
    }
    check(
      "Shift+F10 and the ContextMenu key open the editor's menu, and any contextmenu event they bring is kept from the browser",
      keysOk,
      byKeys.join('; ')
    );

    // A drag that leaves the canvas keeps following the pointer, and ends
    // where it is let go.
    {
      await evaluate(`${STORE()}.clearSelection()`);
      await viewOn('ORD', 1);
      const box = await canvasBox();
      const from = await centerOf('ORD');
      const before = (await geometry()).nodes.find(n => n.id === 'ORD');
      // Out over the page's bar above the canvas, and let go there.
      const out = { x: from.x + 60, y: box.y - 20 };
      await drag(from, out, 12);
      const after = (await geometry()).nodes.find(n => n.id === 'ORD');
      const st = await state();
      check(
        'a drag let go outside the canvas moves the node all the way and ends',
        !!before &&
          !!after &&
          Math.abs(after.x - before.x - 60) <= 1 &&
          Math.abs(after.y - before.y - (out.y - from.y)) <= 1 &&
          !st.gesture &&
          st.canUndo,
        `moved ${after && before ? `${after.x - before.x}, ${after.y - before.y}` : '?'}, pointer ${60}, ${(out.y - from.y).toFixed(1)}; gesture ${st.gesture}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();

      // Out of the window altogether, and let go there.
      const from2 = await centerOf('ORD');
      const gone = { x: -40, y: from2.y - 30 };
      await drag(from2, gone, 12);
      await settle();
      const st2 = await state();
      const rest = await evaluate<boolean>(
        `(() => { const o = ${ED()}.getOverlay(); return o.marquee === null && o.guides.length === 0 && o.drop == null; })()`
      );
      // The next press on empty canvas is an ordinary one.
      const empty = await emptyPoint();
      if (empty) await click(empty);
      const after2 = await state();
      check(
        'a drag let go outside the window ends, and the next click is an ordinary one',
        !st2.gesture &&
          rest &&
          after2.selection.length === 0 &&
          !after2.gesture,
        JSON.stringify({
          gesture: st2.gesture,
          rest,
          selection: after2.selection,
        })
      );
      if ((await state()).canUndo) await evaluate(`${STORE()}.undo()`);
      await settle();
    }

    // Cut through the browser's own cut event, and one undo.
    {
      await evaluate(`${STORE()}.select(['ORD'])`);
      const before = await doc();
      const cut = await evaluate<{ types: string[]; gone: boolean }>(`(() => {
        const svg = document.querySelector('.edit-canvas svg');
        const data = new DataTransfer();
        svg.dispatchEvent(new ClipboardEvent('cut', { clipboardData: data, bubbles: true, cancelable: true }));
        return { types: [...data.types], gone: !${STORE()}.getState().doc.nodes.some(n => n.id === 'ORD') };
      })()`);
      check(
        'a cut event writes the selection in our own form and as text, and takes it out',
        cut.gone &&
          cut.types.includes('application/vnd.drawsmith.fragment+json') &&
          cut.types.includes('text/plain'),
        cut.types.join(', ')
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      check('and one undo puts it back', (await doc()) === before);
    }

    // Copy and paste through the keys, with the browser's own clipboard.
    if (browser.grantClipboard) {
      await browser.grantClipboard();
      const MODC = process.platform === 'darwin' ? META : CTRL;
      await evaluate(`${STORE()}.select(['ORD'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      const count = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      await key('c', 'KeyC', 67, MODC, { commands: ['copy'] });
      await key('v', 'KeyV', 86, MODC, { commands: ['paste'] });
      const pasted = await until(
        `${STORE()}.getState().doc.nodes.length === ${count + 1}`,
        5000
      );
      check(
        "the copy and paste chords go through the browser's own clipboard and add a copy",
        pasted,
        `${count} -> ${(JSON.parse(await doc()) as DiagramDoc).nodes.length}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
    } else
      checks.notDriven(
        "the copy and paste chords go through the browser's own clipboard and add a copy",
        "Playwright's WebKit on a Mac shares the system pasteboard, which a check must not overwrite"
      );

    // Every chord the editor binds reaches the page, and the editor keeps
    // it from the browser. Which chords a browser keeps for itself before
    // the page sees them (closing a tab, its developer tools) cannot be
    // shown headless.
    {
      const MODC = process.platform === 'darwin' ? META : CTRL;
      const apple = process.platform === 'darwin';
      const BITS: Record<string, number> = {
        Shift: SHIFT,
        Alt: ALT,
        Ctrl: CTRL,
        Meta: META,
        Mod: MODC,
      };
      const CODES: Record<string, [string, number]> = {
        ']': ['BracketRight', 221],
        '[': ['BracketLeft', 219],
      };
      await evaluate(`(() => {
        window.__keys = [];
        window.addEventListener('keydown', e => window.__keys.push((e.metaKey ? 'Meta+' : '') + (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code + (e.defaultPrevented ? '' : ' not kept')));
      })()`);
      const tried: string[] = [];
      const missed: string[] = [];
      for (const b of DEFAULT_BINDINGS) {
        const parts = b.keys.split('+');
        const last = parts.pop() as string;
        if (!parts.some(p => p === 'Mod' || p === 'Meta' || p === 'Ctrl'))
          continue;
        if (b.platform && b.platform !== (apple ? 'apple' : 'other')) continue;
        // A host's own action is kept only when the host handles it, and
        // this page handles none.
        if ('action' in b && b.action.type === 'host') continue;
        const mods = parts.reduce((m, p) => m | (BITS[p] ?? 0), 0);
        // Cmd with C, X or V alone would reach the system pasteboard in
        // WebKit; none is bound, but the driver refuses them anyway.
        const [code, keyCode] = CODES[last] ?? [
          `Key${last.toUpperCase()}`,
          last.toUpperCase().charCodeAt(0),
        ];
        // Paste style does something only with a style copied from
        // another element.
        if ('action' in b && b.action.type === 'pasteStyle')
          await evaluate(
            `${STORE()}.apply([{ op: 'update', id: 'PAY', set: { style: { fill: 'violet' } } }]); ${STORE()}.select(['PAY']); ${ED()}.perform({ type: 'copyStyle' })`
          );
        await evaluate(`${STORE()}.select(['ORD']); window.__keys = []`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        const k: Key = { key: last.toLowerCase(), code, keyCode };
        await browser.key('down', k, mods);
        await browser.key('up', k, mods);
        await settle();
        const seen = await evaluate<string[]>('window.__keys.slice()');
        const mine = seen.find(x => x.includes(code));
        tried.push(b.keys);
        if (!mine || mine.endsWith(' not kept'))
          missed.push(`${b.keys}: ${mine ?? 'never seen'}`);
        await evaluate(`${ED()}.closeContextMenu?.()`);
        const palette = await evaluate<boolean>(
          "!!document.querySelector('dialog[open]')"
        );
        if (palette) await key('Escape', 'Escape', 27);
        await evaluate(
          `(() => { const s = ${STORE()}; while (s.getState().canUndo) s.undo(); })()`
        );
        await settle();
      }
      check(
        'every chord the editor binds with Cmd or Ctrl reaches the page and is kept from the browser',
        tried.length > 10 && missed.length === 0,
        `${tried.length} chords${missed.length ? `; ${missed.join('; ')}` : ''}`
      );
    }

    check(
      'no console errors from handles, the grid, menus, drags out and chords',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
