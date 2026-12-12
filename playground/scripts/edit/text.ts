import { axeViolations } from '@drawsmith/checks/axe';
import { CTRL, SHIFT } from '@drawsmith/checks/browser';
import { safariComposition } from '@drawsmith/checks/events';
import { BUILTIN_SHAPES, type DiagramDoc, type Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Editing text where it is drawn. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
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
    centerOf,
    mouse,
    shotBoth,
    key,
    lineEnd,
    endsOnOutline,
    ENGINE,
    ORIGIN,
    check,
    checks,
  } = page;

  // Editing text where it is drawn.
  console.log('\nediting text');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const apple = await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    );
    const MODKEY = apple ? 4 : CTRL;
    const FIELD = "document.querySelector('.drawsmith-text-field')";
    const field = () =>
      evaluate<{
        value: string;
        start: number;
        end: number;
        focused: boolean;
        name: string;
        align: string;
        rtl: boolean;
        size: number;
      } | null>(
        `(() => { const t = ${FIELD}; if (!t) return null; return { value: t.value, start: t.selectionStart, end: t.selectionEnd, focused: document.activeElement === t, name: t.getAttribute('aria-label'), align: getComputedStyle(t).textAlign, rtl: t.matches(':dir(rtl)'), size: parseFloat(getComputedStyle(t).fontSize) * ${ED()}.viewport.get().zoom }; })()`
      );
    const labelOf = async (id: string) => {
      const d = JSON.parse(await doc()) as DiagramDoc;
      return (
        d.nodes.find(n => n.id === id) ??
        d.edges.find(e => e.id === id) ??
        d.groups?.find(g => g.id === id)
      )?.label;
    };
    const svgFocused = () =>
      evaluate<boolean>(
        "document.activeElement === document.querySelector('.edit-canvas svg')"
      );
    async function doubleClick(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }
    const type = async (text: string) => {
      await browser.insertText(text);
      await settle();
    };
    /** Where the first character of the drawn text of `selector` starts
     *  on screen: its glyph cell's left and top. */
    const drawnStart = (selector: string) =>
      evaluate<{ x: number; y: number } | null>(`(() => {
        const t = document.querySelector('${selector}');
        if (!t || !t.getNumberOfChars()) return null;
        const r = t.getExtentOfChar(0);
        const m = t.getScreenCTM();
        const p = new DOMPoint(r.x, r.y).matrixTransform(m);
        return { x: p.x, y: p.y };
      })()`);
    /** The same for the field: its text laid out by a copy of it in a
     *  plain element, whose first character the page can measure. */
    const fieldStart = () =>
      evaluate<{ x: number; y: number } | null>(`(() => {
        const t = ${FIELD};
        if (!t) return null;
        const cs = getComputedStyle(t);
        const d = document.createElement('div');
        for (const p of cs) d.style.setProperty(p, cs.getPropertyValue(p));
        d.style.overflow = 'visible';
        d.dir = 'auto';
        d.textContent = t.value;
        t.parentElement.append(d);
        const range = document.createRange();
        let n = 0;
        while (/\\s/.test(t.value[n] ?? '')) n++;
        range.setStart(d.firstChild, n);
        range.setEnd(d.firstChild, n + 1);
        const r = range.getClientRects()[0];
        d.remove();
        return r ? { x: r.left, y: r.top } : null;
      })()`);
    const off = (a: Point | null, b: Point | null) =>
      a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) : Infinity;
    const nodeText = (id: string) =>
      `[data-drawsmith-part=node][data-drawsmith-id="${id}"] text`;
    const focusOn = async (id: string, zoom = 1) => {
      const g = await geometry();
      const b =
        g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
      if (b)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${(b.x + b.w / 2) * zoom}, y: r.height / 2 - ${(b.y + b.h / 2) * zoom}, zoom: ${zoom} }); })()`
        );
      await settle();
    };

    // A node, by a double click.
    await focusOn('ORD');
    const original = await doc();
    const drawnBefore = await drawnStart(nodeText('ORD'));
    await doubleClick(await centerOf('ORD'));
    const opened = await field();
    check(
      'a double click on a node opens a field with its text selected',
      opened?.value === 'Orders service' &&
        opened.start === 0 &&
        opened.end === opened.value.length &&
        opened.focused &&
        opened.name === 'Edit label of Orders service',
      JSON.stringify(opened)
    );
    check(
      'the drawn label is hidden while the field is open',
      (await evaluate<number>(
        `document.querySelectorAll('${nodeText('ORD')}').length`
      )) === 0
    );
    const fieldBefore = await fieldStart();
    check(
      "the field's first line starts within a pixel of the drawn label's",
      off(drawnBefore, fieldBefore) <= 1,
      `drawn ${JSON.stringify(drawnBefore)}, field ${JSON.stringify(fieldBefore)}, ${off(drawnBefore, fieldBefore).toFixed(2)} px`
    );
    await shotBoth('15-text-node');
    await type('Order handling');
    check(
      'typing replaces the text, and the document follows as it is typed',
      (await field())?.value === 'Order handling' &&
        (await labelOf('ORD')) === 'Order handling' &&
        (await state()).gesture
    );
    const typedStart = await fieldStart();
    await key('Enter', 'Enter', 13);
    const drawnAfter = await drawnStart(nodeText('ORD'));
    check(
      'Enter commits: the field closes, the label is drawn where it was typed, and the node stays selected with the canvas focused',
      !(await field()) &&
        (await labelOf('ORD')) === 'Order handling' &&
        (await state()).selection.join() === 'ORD' &&
        (await svgFocused()) &&
        off(typedStart, drawnAfter) <= 1,
      `field ${JSON.stringify(typedStart)}, drawn ${JSON.stringify(drawnAfter)}`
    );
    check('the edit is one undo step', (await state()).canUndo);
    await key('z', 'KeyZ', 90, MODKEY);
    await need(`${ED()}.getGeometry() !== null`);
    check(
      'one undo puts the document back byte for byte',
      (await doc()) === original && !(await state()).canUndo
    );

    // At other zooms the text in the field is drawn where the label was,
    // read from the pixels shown: the label's region before the field
    // opens, and again with the field open (caret at the end, outline and
    // caret hidden), laid where they agree best. Escape then gives the
    // canvas its focus back. Below 80% the field is scaled up to stay
    // readable, which a later check holds.
    const pixelShift = async (
      before: Uint8Array,
      after: Uint8Array
    ): Promise<{ dx: number; dy: number }> =>
      evaluate(`(async () => {
        const read = async b64 => {
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d');
          g.drawImage(bitmap, 0, 0);
          return g.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const a = await read(${JSON.stringify(Buffer.from(before).toString('base64'))});
        const b = await read(${JSON.stringify(Buffer.from(after).toString('base64'))});
        const lum = (d, i) => d[i] + d[i + 1] + d[i + 2];
        let best = null;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            let sum = 0;
            for (let y = 4; y < a.height - 4; y++)
              for (let x = 4; x < a.width - 4; x++) {
                const i = (y * a.width + x) * 4;
                const j = ((y + dy) * b.width + x + dx) * 4;
                sum += Math.abs(lum(a.data, i) - lum(b.data, j));
              }
            if (!best || sum < best.sum) best = { dx, dy, sum };
          }
        return { dx: best.dx, dy: best.dy };
      })()`);
    for (const zoom of [0.8, 1.5, 2]) {
      const percent = `${Math.round(zoom * 100)}%`;
      await focusOn('ORD', zoom);
      await Bun.sleep(100);
      const clip = await evaluate<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>(
        `(() => { const r = document.querySelector('${nodeText('ORD')}').getBoundingClientRect(); return { x: Math.floor(r.left) - 6, y: Math.floor(r.top) - 6, width: Math.ceil(r.width) + 12, height: Math.ceil(r.height) + 12 }; })()`
      );
      const before = await browser.screenshot(clip, 1);
      await doubleClick(await centerOf('ORD'));
      await evaluate(
        `(() => { const f = ${FIELD}; window.__fieldLook = [f.style.outline, f.style.caretColor]; f.style.outline = 'none'; f.style.caretColor = 'transparent'; f.setSelectionRange(f.value.length, f.value.length); })()`
      );
      await Bun.sleep(100);
      await settle();
      const after = await browser.screenshot(clip, 1);
      const shift = await pixelShift(before, after);
      // In both engines the field's text sits up to a canvas unit higher
      // than the drawn label, so the bar is a unit, a whole pixel at least.
      const unit = Math.max(1, Math.ceil(zoom));
      check(
        `at ${percent}, the text in the field is drawn within a canvas unit of where the label was`,
        Math.abs(shift.dx) <= unit && Math.abs(shift.dy) <= unit,
        `moved ${shift.dx}, ${shift.dy} px; a unit is ${zoom} px`
      );
      if (zoom === 2) {
        await evaluate(
          `(() => { const f = ${FIELD}; [f.style.outline, f.style.caretColor] = window.__fieldLook; f.select(); })()`
        );
        await shotPair('text-field');
      }
      await key('Escape', 'Escape', 27);
      check(
        `at ${percent}, Escape closes the field, leaves the label as it was and focuses the canvas`,
        !(await field()) &&
          (await labelOf('ORD')) === 'Orders service' &&
          (await svgFocused()) &&
          !(await state()).canUndo
      );
    }
    await focusOn('ORD');

    // A long label grows the node as layout would.
    {
      const d0 = JSON.parse(await doc()) as DiagramDoc;
      const box0 = (await geometry()).nodes.find(n => n.id === 'ORD');
      await doubleClick(await centerOf('ORD'));
      const words =
        'Orders service that also takes refunds, returns and partial shipments'.split(
          ' '
        );
      const mid: string[] = [];
      let checked = 0;
      let grew = false;
      for (const [i, w] of words.entries()) {
        await type(i === 0 ? w : ` ${w}`);
        await settle();
        const g = await geometry();
        const b = g.nodes.find(n => n.id === 'ORD');
        if (b && box0 && (b.w > box0.w || b.h > box0.h)) grew = true;
        const ends = endsOnOutline(g, JSON.parse(await doc()), 'ORD');
        checked += ends.checked;
        mid.push(...ends.off);
      }
      await shotBoth('16-text-grown');
      check(
        'a long label makes the node larger as it is typed, with its edges on its outline',
        grew && checked > 0 && mid.length === 0,
        `${checked} ends checked${mid.length ? `; off: ${mid.slice(0, 3).join(', ')}` : ''}`
      );
      await key('Enter', 'Enter', 13);
      await settle();
      const g1 = await geometry();
      const box1 = g1.nodes.find(n => n.id === 'ORD');
      const spill = await evaluate<string[]>(`(() => {
        const out = [];
        for (const g of document.querySelectorAll('[data-drawsmith-part=node][data-drawsmith-id]')) {
          const shape = g.querySelector('path, rect, ellipse, polygon');
          const texts = g.querySelectorAll('text');
          if (!shape || !texts.length) continue;
          const s = shape.getBoundingClientRect();
          for (const t of texts) {
            const r = t.getBoundingClientRect();
            if (r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5)
              out.push(g.dataset.drawsmithId + ': ' + t.textContent);
          }
        }
        return out;
      })()`);
      check(
        'after commit no label overflows its node',
        spill.length === 0,
        spill.slice(0, 3).join('; ')
      );
      // Undo and redo draw the node again from the document alone, as
      // layout sizes it: the size it grew to is that size.
      await key('z', 'KeyZ', 90, MODKEY);
      await need(
        `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').w === ${box0?.w}`
      );
      await key('z', 'KeyZ', 90, MODKEY | SHIFT);
      await need(
        `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').w === ${box1?.w}`
      );
      const redrawn = (await geometry()).nodes.find(n => n.id === 'ORD');
      check(
        'the size it grew to is the size layout gives the new label',
        !!box1 &&
          redrawn?.w === box1.w &&
          redrawn.h === box1.h &&
          (box1.w > (box0?.w ?? 0) || box1.h > (box0?.h ?? 0)),
        `${JSON.stringify(box0 && { w: box0.w, h: box0.h })} -> ${JSON.stringify(box1 && { w: box1.w, h: box1.h })}, drawn again ${JSON.stringify(redrawn && { w: redrawn.w, h: redrawn.h })}`
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await need(`${STORE()}.getState().canUndo === false`);
      check(
        'and undo takes it all back',
        JSON.stringify(JSON.parse(await doc())) === JSON.stringify(d0)
      );
    }

    // Shift+Enter adds a line; Escape puts everything back.
    {
      await focusOn('PAY');
      const before = await doc();
      const g0 = JSON.stringify(await geometry());
      const box0 = JSON.parse(g0).nodes.find(
        (n: { id: string }) => n.id === 'PAY'
      );
      await doubleClick(await centerOf('PAY'));
      // A real key with its text, so the field's own default adds the line.
      const shiftEnter = () => key('Enter', 'Enter', 13, SHIFT, { text: '\r' });
      await type('Payments');
      await shiftEnter();
      await type('and');
      await shiftEnter();
      await type('refunds');
      const two = await field();
      const box1 = (await geometry()).nodes.find(n => n.id === 'PAY');
      check(
        'Shift+Enter adds lines and the node grows to hold them',
        two?.value === 'Payments\nand\nrefunds' && !!box1 && box1.h > box0.h,
        `${JSON.stringify(two?.value)}, height ${box0.h} -> ${box1?.h}`
      );
      await key('Escape', 'Escape', 27);
      await settle();
      check(
        'Escape closes the field and restores the text and the size exactly',
        !(await field()) &&
          (await doc()) === before &&
          JSON.stringify(await geometry()) === g0 &&
          !(await state()).canUndo &&
          (await svgFocused())
      );
    }

    // Typing with a node selected starts editing with that character.
    {
      await evaluate(`${STORE()}.select(['CDN'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await key('E', 'KeyE', 69, SHIFT, { text: 'E' });
      const started = await field();
      check(
        'a printable key with a node selected starts editing with that character',
        started?.value === 'E' &&
          started.start === 1 &&
          started.focused &&
          (await labelOf('CDN')) === 'E',
        JSON.stringify(started)
      );
      await type('dge cache');
      await key('Enter', 'Enter', 13);
      check(
        'and what follows is typed after it',
        (await labelOf('CDN')) === 'Edge cache'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    }

    // An edge label, by a double click on it.
    {
      const g = await geometry();
      const d = JSON.parse(await doc()) as DiagramDoc;
      const E = d.edges.find(e => e.label === 'order.created')?.id ?? '';
      const BARE =
        d.edges.find(e => e.from === 'GW' && e.to === 'ORD')?.id ?? '';
      const r = g.edges.find(e => e.id === E)?.label;
      if (!r) throw new Error('no edge labelled order.created');
      const before = await doc();
      await doubleClick(await toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 }));
      const opened = await field();
      check(
        'a double click on an edge label opens a field with its text selected',
        opened?.value === 'order.created' &&
          opened.start === 0 &&
          opened.end === opened.value.length &&
          opened.name === 'Edit label of order.created',
        JSON.stringify(opened)
      );
      await type('order.placed');
      await shotBoth('17-text-edge-label');
      await key('Enter', 'Enter', 13);
      await need(
        `${ED()}.getScene().items.some(i => i.id === '${E}' && i.part === 'edge-label' && JSON.stringify(i).includes('order.placed'))`
      );
      check(
        'Enter writes the edge label and it is drawn',
        (await labelOf(E)) === 'order.placed' &&
          (await state()).selection.join() === E &&
          (await svgFocused())
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      check('one undo takes it back', (await doc()) === before);
      // An edge with no label: Enter with it selected starts one.
      await evaluate(`${STORE()}.select(['${BARE}'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await key('Enter', 'Enter', 13);
      const empty = await field();
      check(
        'Enter on an edge with no label opens an empty field at its label place',
        empty?.value === '' && empty.focused,
        JSON.stringify(empty)
      );
      await type('reads');
      await key('Tab', 'Tab', 9);
      await need(
        `${ED()}.getScene().items.some(i => i.id === '${BARE}' && i.part === 'edge-label')`
      );
      check(
        'Tab commits, and the new label is drawn',
        (await labelOf(BARE)) === 'reads' && !(await field())
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    }

    // A frame title, by a double click on it.
    {
      await focusOn('Services');
      const g = await geometry();
      const f = g.groups.find(x => x.id === 'Services');
      if (!f) throw new Error('no Services frame');
      const before = await doc();
      const drawn = await drawnStart(
        '[data-drawsmith-part=frame-title][data-drawsmith-id="Services"] text'
      );
      await doubleClick(await toScreen({ x: f.x + 22, y: f.y + 14 }));
      const opened = await field();
      const at = await fieldStart();
      check(
        "a double click on a frame's title opens a field with it selected, where the title is drawn",
        opened?.value === 'Services' &&
          opened.end === 8 &&
          opened.name === 'Edit title of Services' &&
          off(drawn, at) <= 1,
        `${JSON.stringify(opened)}; drawn ${JSON.stringify(drawn)}, field ${JSON.stringify(at)}`
      );
      await type('Backend services');
      await shotBoth('18-text-frame-title');
      await key('Enter', 'Enter', 13);
      await need(
        `${ED()}.getScene().items.some(i => i.id === 'Services' && i.part === 'frame-title' && JSON.stringify(i).includes('Backend services'))`
      );
      check(
        'Enter writes the title and it is drawn',
        (await labelOf('Services')) === 'Backend services'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      check('one undo takes it back', (await doc()) === before);
    }

    // Keys in the field are the field's.
    {
      await focusOn('W');
      const before = JSON.parse(await doc()) as DiagramDoc;
      const history = await state();
      await doubleClick(await centerOf('W'));
      await lineEnd();
      await key('ArrowLeft', 'ArrowLeft', 37);
      await key('ArrowLeft', 'ArrowLeft', 37);
      const moved = await field();
      await key('Delete', 'Delete', 46);
      const deleted = await field();
      await type('X');
      await key('z', 'KeyZ', 90, MODKEY, { commands: apple ? ['undo'] : [] });
      const undone = await field();
      const now = JSON.parse(await doc()) as DiagramDoc;
      const box = (d: DiagramDoc) => {
        const n = d.nodes.find(m => m.id === 'W');
        return `${n?.x},${n?.y}`;
      };
      // The field's own undo takes back the typed X in Chrome; WebKit
      // groups typing with the delete before it and takes back both.
      const afterUndo = ENGINE === 'webkit' ? 'Web app' : 'Web ap';
      check(
        'while the field is open, the arrows, Delete and the undo chord act on the text, not the diagram',
        moved?.start === 5 &&
          deleted?.value === 'Web ap' &&
          undone?.value === afterUndo &&
          undone.focused &&
          now.nodes.length === before.nodes.length &&
          box(now) === box(before) &&
          (await state()).gesture &&
          history.canUndo === false,
        `caret ${moved?.start}, after Delete ${JSON.stringify(deleted?.value)}, after undo ${JSON.stringify(undone?.value)}`
      );
      await key('Escape', 'Escape', 27);
      check(
        'and Escape leaves the document as it was',
        JSON.stringify(JSON.parse(await doc())) === JSON.stringify(before)
      );
    }

    // Arabic, in a node and in a frame title.
    {
      await focusOn('PAY');
      await doubleClick(await centerOf('PAY'));
      const arabic = 'خدمة الدفع';
      await type(arabic);
      const f = await field();
      check(
        'Arabic typed into a node is right to left and centred, as the label will be',
        f?.rtl === true && f.align === 'center',
        JSON.stringify(f)
      );
      await shotBoth('19-text-arabic');
      await key('Enter', 'Enter', 13);
      const drawnRtl = await evaluate<string | null>(
        `document.querySelector('${nodeText('PAY')}')?.getAttribute('direction')`
      );
      check(
        'and commits unchanged, drawn right to left',
        (await labelOf('PAY')) === arabic && drawnRtl === 'rtl'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      await focusOn('Data');
      const g = await geometry();
      const fr = g.groups.find(x => x.id === 'Data');
      if (!fr) throw new Error('no Data frame');
      await doubleClick(await toScreen({ x: fr.x + 18, y: fr.y + 14 }));
      await type('البيانات');
      const t = await field();
      const right = await evaluate<number>(
        `${FIELD}.getBoundingClientRect().right`
      );
      const frameRight = (await toScreen({ x: fr.x + fr.w, y: fr.y })).x;
      check(
        'an Arabic frame title is right-aligned at the right of the frame',
        t?.rtl === true &&
          t.align === 'right' &&
          right <= frameRight &&
          right > frameRight - 20,
        `${JSON.stringify(t)}, field right ${right.toFixed(1)}, frame right ${frameRight.toFixed(1)}`
      );
      await key('Escape', 'Escape', 27);
    }

    // An input method's confirming Enter is not a commit.
    if (browser.compose) {
      await focusOn('NOTIF');
      await doubleClick(await centerOf('NOTIF'));
      await browser.compose('つうち');
      // Chrome's order: the Enter's key down while composing, then the
      // text, then its key up.
      const enter = { key: 'Enter', code: 'Enter', keyCode: 229 };
      await browser.key('down', enter);
      await browser.insertText('通知');
      await browser.key('up', { ...enter, keyCode: 13 });
      await settle();
      const composed = await field();
      check(
        'the Enter that confirms a composition does not commit the edit',
        composed?.value === '通知' && composed.focused,
        JSON.stringify(composed)
      );
      await key('Enter', 'Enter', 13);
      check(
        'and the next Enter does',
        !(await field()) && (await labelOf('NOTIF')) === '通知'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    } else {
      const why = "Playwright's WebKit has no input method to compose with";
      checks.notDriven(
        'the Enter that confirms a composition does not commit the edit',
        why
      );
      checks.notDriven('and the next Enter does', why);
    }
    // Safari's order, made by the page in both engines: the composition
    // ends first, and the Enter that confirmed it arrives after with key
    // code 229 and isComposing false.
    {
      await focusOn('NOTIF');
      await doubleClick(await centerOf('NOTIF'));
      await evaluate(safariComposition('通知'));
      await settle();
      const composed = await field();
      check(
        "in Safari's order of composition events, the Enter that confirms the text does not commit the edit",
        composed?.value === '通知' && composed.focused,
        JSON.stringify(composed)
      );
      await key('Escape', 'Escape', 27);
      check(
        'and Escape then puts the label back',
        !(await field()) && (await labelOf('NOTIF')) !== '通知'
      );
    }
    await evaluate(
      `${STORE()}.run((ctx) => ({ ops: [{ op: 'update', id: 'RD', set: { locked: true } }] }), {})`
    );
    await focusOn('RD');
    await doubleClick(await centerOf('RD'));
    check('a double click on a locked node opens no field', !(await field()));
    await key('z', 'KeyZ', 90, MODKEY);
    await settle();

    // Far zoomed out, the field keeps a readable size about the element.
    {
      await focusOn('AUTH');
      await evaluate(`${ED()}.viewport.zoomTo(0.3)`);
      await settle();
      await evaluate(`${STORE()}.select(['AUTH'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await key('F2', 'F2', 113);
      const small = await field();
      const middle = await evaluate<{ field: number; node: number }>(`(() => {
        const r = ${FIELD}.getBoundingClientRect();
        const g = ${ED()}.getGeometry().nodes.find(n => n.id === 'AUTH');
        const c = ${ED()}.viewport.toClient(g.x + g.w / 2, g.y + g.h / 2);
        return { field: r.left + r.width / 2, node: c.x };
      })()`);
      check(
        'zoomed far out, the field keeps a readable size, centred on the node',
        !!small &&
          small.size >= 11.9 &&
          Math.abs(middle.field - middle.node) <= 1.5,
        `${small?.size.toFixed(1)} px on screen, centre ${middle.field.toFixed(1)} vs ${middle.node.toFixed(1)}`
      );
      await shot('20-text-zoomed-out');
      await key('Escape', 'Escape', 27);
      await evaluate(`${ED()}.viewport.zoomTo(1)`);
      await settle();
    }

    // The field on every built-in shape stands where its text is drawn:
    // with no text, its caret where the first letter typed appears and that
    // letter where it is drawn once committed; with one line and with three,
    // on the drawn text; at the shape's own size and resized, in the
    // corners of the alignments the style allows.
    {
      const sample = await doc();
      type Case = {
        id: string;
        label: string;
        w?: number;
        h?: number;
        align?: 'left' | 'center' | 'right';
        valign?: 'top' | 'middle' | 'bottom';
      };
      const VARIANTS: Omit<Case, 'id'>[] = [
        { label: '' },
        { label: 'One line' },
        { label: 'Three\nline\nlabel' },
        { label: '', w: 200, h: 150, align: 'left', valign: 'top' },
        { label: 'One line', w: 200, h: 150, align: 'left', valign: 'top' },
        { label: 'One line', w: 200, h: 150, align: 'right', valign: 'bottom' },
      ];
      const cases: (Case & { shape: string })[] = [];
      for (const shape of BUILTIN_SHAPES)
        for (const [i, v] of VARIANTS.entries())
          cases.push({ ...v, shape, id: `${shape}-${i}` });
      const d: DiagramDoc = {
        version: 1,
        kind: 'flowchart',
        nodes: cases.map((c, i) => ({
          id: c.id,
          shape: c.shape as DiagramDoc['nodes'][number]['shape'],
          label: c.label,
          x: (i % 18) * 280,
          y: Math.floor(i / 18) * 280,
          ...(c.w ? { w: c.w, h: c.h } : {}),
          ...(c.align ? { style: { align: c.align, valign: c.valign } } : {}),
        })),
        edges: [],
      };
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await need(`${ED()}.getGeometry()?.nodes.length === ${cases.length}`);
      await settle();
      /** The caret of the field: the middle of its box, for a field with
       *  nothing in it, aligned as its text will be. */
      const caret = () =>
        evaluate<{ x: number; y: number; align: string } | null>(`(() => {
          const t = ${FIELD}; if (!t) return null;
          const r = t.getBoundingClientRect(); const cs = getComputedStyle(t);
          const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight);
          const align = cs.textAlign;
          const x = align === 'left' || align === 'start' ? r.left + pl : align === 'right' || align === 'end' ? r.right - pr : r.left + r.width / 2;
          return { x, y: r.top + r.height / 2, align };
        })()`);
      const zoom = 1;
      const misses: string[] = [];
      let worst = { id: '', off: 0 };
      for (const c of cases) {
        await focusOn(c.id, zoom);
        // Read before the field opens, which takes the drawn text away.
        const before = c.label ? await drawnStart(nodeText(c.id)) : null;
        await evaluate(`${STORE()}.select([${JSON.stringify(c.id)}])`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        await key('Enter', 'Enter', 13, 0, { text: '\r' });
        let apart: number;
        if (c.label) {
          apart = off(await fieldStart(), before);
          await key('Escape', 'Escape', 27);
        } else {
          const empty = await caret();
          await type('W');
          const typed = await fieldStart();
          const width = await evaluate<number>(
            `(() => { const t = ${FIELD}; const c = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(t); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; return c.measureText('W').width; })()`
          );
          await key('Enter', 'Enter', 13, 0, { text: '\r' });
          await need(
            `!!document.querySelector(${JSON.stringify(nodeText(c.id))})`
          );
          const drawn = await drawnStart(nodeText(c.id));
          // The caret against where the letter's cell starts, by the side
          // the text is aligned to; its middle against the letter's line.
          const lead =
            empty && typed
              ? empty.align === 'center'
                ? Math.abs(empty.x - (typed.x + width / 2))
                : empty.align === 'right' || empty.align === 'end'
                  ? Math.abs(empty.x - (typed.x + width))
                  : Math.abs(empty.x - typed.x)
              : Number.POSITIVE_INFINITY;
          apart = Math.max(lead, off(typed, drawn));
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
        const canvas = apart / zoom;
        // A fragment's title is centred in a tab that grows to the right
        // with it, so its middle moves by half of what a letter adds.
        const reach = c.shape === 'fragment' ? 4 : 1;
        if (!(canvas <= reach)) misses.push(`${c.id} ${canvas.toFixed(2)}`);
        if (canvas > worst.off) worst = { id: c.id, off: canvas };
      }
      check(
        'on every built-in shape, empty, one line and three, at its own size and resized, the field stands within a unit of the drawn text',
        misses.length === 0,
        misses.slice(0, 12).join(', ')
      );
      if (worst.id) {
        await focusOn(worst.id, 2);
        await evaluate(`${STORE()}.select([${JSON.stringify(worst.id)}])`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        await key('Enter', 'Enter', 13, 0, { text: '\r' });
        await shot('20b-text-field-worst-shape');
        await key('Escape', 'Escape', 27);
      }
      await evaluate(`${STORE()}.load(${sample})`);
      await settle();
    }

    // A node of fixed width whose room narrows as it grows taller (a
    // stadium's ends, an ellipse, a diamond) grows a few lines tall as a
    // long label is typed into it, and keeps that size once committed.
    {
      const sample = await doc();
      const SHAPES = ['stadium', 'ellipse', 'diamond'] as const;
      const d: DiagramDoc = {
        version: 1,
        kind: 'flowchart',
        nodes: SHAPES.map((shape, i) => ({
          id: `fixed-${shape}`,
          shape,
          label: 'Start',
          w: 160,
          x: i * 320,
          y: 0,
        })),
        edges: [],
      };
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await need(`${ED()}.getGeometry()?.nodes.length === ${SHAPES.length}`);
      await settle();
      const words =
        'A much longer label that has to wrap onto several lines'.split(' ');
      const tall: string[] = [];
      const sizes: string[] = [];
      for (const shape of SHAPES) {
        const id = `fixed-${shape}`;
        await focusOn(id);
        await doubleClick(await centerOf(id));
        let most = 0;
        for (const [i, w] of words.entries()) {
          await type(i === 0 ? w : ` ${w}`);
          await settle();
          const b = (await geometry()).nodes.find(n => n.id === id);
          most = Math.max(most, b?.h ?? 0);
        }
        if (shape === 'stadium') await shot('20c-text-fixed-stadium-typing');
        await key('Enter', 'Enter', 13);
        await settle();
        const b = (await geometry()).nodes.find(n => n.id === id);
        sizes.push(`${shape} ${b?.w}x${b?.h} (most ${most})`);
        if (b?.w !== 160 || most > 260 || b.h > 260)
          tall.push(`${shape} ${b?.w}x${b?.h}, ${most} while typing`);
      }
      await focusOn('fixed-ellipse');
      await shot('20d-text-fixed-width-grown');
      check(
        'a long label typed into a stadium, an ellipse and a diamond of fixed width makes each a few lines tall, while typing and once committed',
        tall.length === 0,
        tall.length ? tall.join('; ') : sizes.join('; ')
      );
      await evaluate(`${STORE()}.load(${sample})`);
      await settle();
    }
    await focusOn('GW');
    await doubleClick(await centerOf('GW'));
    for (const mode of ['light', 'dark']) {
      await evaluate(
        `document.documentElement.classList.toggle('dark', ${mode === 'dark'}); document.documentElement.classList.toggle('light', ${mode === 'light'})`
      );
      await settle();
      const found = await axeViolations({ evaluate });
      check(
        `axe: no violations with the field open, ${mode}`,
        found.length === 0 && !!(await field()),
        found.map(v => `${v.id}: ${v.help}`).join('; ')
      );
    }
    await evaluate(
      "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
    );
    await key('Escape', 'Escape', 27);
  }
}

if (import.meta.main) await runAlone(run);
