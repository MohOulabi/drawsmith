// Groups and frames as people know them from other editors.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/groups.ts                  (from examples/react-vite)
//   bun scripts/edit/groups.ts --engine webkit

import { join } from 'node:path';
import { ALT, CTRL, META, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Groups and frames as people know them from other editors. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    ED,
    STORE,
    doc,
    geometry,
    toScreen,
    centerOf,
    mouse,
    click,
    drag,
    key,
    ENGINE,
    pictures,
    EXACT,
    check,
  } = page;

  // Groups and frames, as people know them from
  // other editors. Group (Mod+G) makes a group that is not drawn: a click
  // on any member selects it, a drag moves it whole, a double click goes
  // inside at the member under the pointer, which then moves alone and
  // stays in; Escape goes out one level and a click outside all the way.
  // Frame selection makes a drawn frame whose title is always reachable,
  // and a style given to a frame stays on the frame.
  console.log('\ngroups and frames');
  {
    const errorsBefore = errors.length;
    const MODG = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;
    const BOARD: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'Order', x: 60, y: 140, w: 140, h: 60 },
        { id: 'b', label: 'Pay', x: 330, y: 140, w: 140, h: 60 },
        { id: 'c', label: 'Ship', x: 600, y: 140, w: 140, h: 60 },
        { id: 'out', label: 'Outside', x: 330, y: 460, w: 140, h: 60 },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
        { id: 'bo', from: 'b', to: 'out' },
      ],
    };
    const BACK = {
      id: 'back',
      label: 'Fulfilment',
      x: 20,
      y: 40,
      w: 760,
      h: 220,
      backdrop: true,
    };
    async function load(d: DiagramDoc): Promise<void> {
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${d.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(300);
      await settle();
    }
    async function dbl(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }
    const now = () =>
      evaluate<{ selection: string[]; entered: string | null }>(
        `(() => { const s = ${STORE()}.getState(); return { selection: [...s.selection], entered: s.entered }; })()`
      );
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const groupItems = () =>
      evaluate<number>(
        `${ED()}.getScene().items.filter(i => i.kind === 'group').length`
      );
    const field = () =>
      evaluate<string | null>(`${ED()}.getOverlay().field?.id ?? null`);
    const at = (x: number, y: number) => toScreen({ x, y });
    const sameSel = (
      s: { selection: string[]; entered: string | null },
      sel: string[],
      entered: string | null
    ) =>
      JSON.stringify([...s.selection].sort()) ===
        JSON.stringify([...sel].sort()) && s.entered === entered;
    async function pictureBoth(name: string): Promise<void> {
      if (!pictures) return;
      await settle();
      await Bun.write(
        join(pictures, `${name}-light.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.add('dark'); document.documentElement.classList.remove('light')"
      );
      await settle();
      await Bun.write(
        join(pictures, `${name}-dark.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
      );
      await settle();
    }

    // The first story: two elements grouped, then a double click.
    await load(BOARD);
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await evaluate(`${ED()}.focus()`);
    await key('g', 'KeyG', 71, MODG);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const made = (await current()).groups?.[0];
    check(
      'Group makes a group that is not drawn, and draws nothing new',
      made?.frame === false && (await groupItems()) === 0,
      JSON.stringify(made)
    );
    const g = made?.id ?? '';
    check(
      'it is selected and outlined round what it holds, with one box of handles that resizes what it holds',
      await evaluate<boolean>(`(() => {
        const o = ${ED()}.getOverlay();
        const a = ${ED()}.getGeometry().nodes.find(n => n.id === 'a');
        const b = ${ED()}.getGeometry().nodes.find(n => n.id === 'b');
        const box = o.selection[0]?.box;
        return o.selection.length === 1 && o.handles.length === 8 && JSON.stringify(o.resizeBox) === JSON.stringify(box) && !!box &&
          box.x === a.x && box.y === Math.min(a.y, b.y) && box.x + box.w === b.x + b.w;
      })()`)
    );
    check(
      'and said to be a group of two',
      (await evaluate<string>(`${ED()}.getAnnouncement()`)) ===
        'Group of 2 elements selected'
    );
    await pictureBoth('group-selected');
    await dbl(await centerOf('b'));
    check(
      'a double click on a member goes inside at that member, with no text field yet',
      sameSel(await now(), ['b'], g) && (await field()) === null,
      JSON.stringify(await now())
    );
    check(
      'and a faint outline shows the group while inside it',
      await evaluate<boolean>(
        `!!document.querySelector('.edit-canvas .drawsmith-entered[data-drawsmith-outline="${g}"]')`
      )
    );
    await pictureBoth('group-entered');
    await dbl(await centerOf('b'));
    check('a second double click edits its text', (await field()) === 'b');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes the field first',
      (await field()) === null && sameSel(await now(), ['b'], g)
    );
    await key('Escape', 'Escape', 27);
    check(
      'then goes out one level, to the group',
      sameSel(await now(), [g], null)
    );
    await key('Escape', 'Escape', 27);
    check('then clears', sameSel(await now(), [], null));

    // A frame's title, reached even when it has none.
    await load(BOARD);
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await evaluate(`${ED()}.focus()`);
    await key('g', 'KeyG', 71, MODG | ALT);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 1`
    );
    await settle();
    const frame = (await current()).groups?.[0];
    check(
      'Frame selection makes a titled frame',
      frame?.label === 'Frame' && frame.frame === undefined
    );
    const fid = frame?.id ?? '';
    await pictureBoth('frame-selected');
    await key('Enter', 'Enter', 13);
    check('Enter opens a selected frame’s title', (await field()) === fid);
    await key('a', 'KeyA', 65, MODG);
    await key('Backspace', 'Backspace', 8);
    await key('Enter', 'Enter', 13);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'an empty title stays empty',
      (await current()).groups?.[0]?.label === undefined
    );
    await evaluate(`${STORE()}.clearSelection()`);
    const fb = (await geometry()).groups.find(x => x.id === fid);
    const aBox = (await geometry()).nodes.find(n => n.id === 'a');
    // Open canvas in the strip, between the members.
    const strip = await at(
      ((aBox?.x ?? 0) + (aBox?.w ?? 0) + 330) / 2,
      (fb?.y ?? 0) + 8
    );
    await dbl(strip);
    check(
      'a double click in the title strip of a frame with no title opens it',
      (await field()) === fid
    );
    await browser.insertText('Checkout');
    await settle();
    await pictureBoth('frame-title-typing');
    await key('Enter', 'Enter', 13);
    await need(`${ED()}.getStatus() === 'ok'`);
    check(
      'and what is typed becomes its title',
      (await current()).groups?.[0]?.label === 'Checkout'
    );
    const below = await at(
      ((aBox?.x ?? 0) + (aBox?.w ?? 0) + 330) / 2,
      (fb?.y ?? 0) + (fb?.h ?? 0) - 4
    );
    await dbl(below);
    check(
      'a double click lower in the frame does not',
      (await field()) === null
    );

    // The second story: styling the container.
    const titled = (await geometry()).groups.find(x => x.id === fid);
    await click(await at((titled?.x ?? 0) + 24, (titled?.y ?? 0) + 12));
    check(
      'a click on the title selects the frame',
      sameSel(await now(), [fid], null)
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'styleSelection', args: { style: { color: 'rose', fill: 'amber', shape: 'circle' } } })`
    );
    await need(`${ED()}.getStatus() === 'ok'`);
    const styled = await current();
    check(
      'a style given to a frame changes the frame alone',
      styled.groups?.[0]?.style?.color === 'rose' &&
        styled.nodes.every(n => n.style === undefined && n.shape === undefined),
      JSON.stringify(styled.groups?.[0])
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'setFrame', args: { frame: false } })`
    );
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 0`
    );
    check(
      'turned into a group, nothing of it is drawn, as one undo step',
      (await groupItems()) === 0 &&
        (await current()).groups?.[0]?.frame === false
    );
    await click(await centerOf('a'));
    check(
      'a click on a member selects the group',
      sameSel(await now(), [fid], null)
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'styleSelection', args: { style: { fill: 'teal' } } })`
    );
    await need(`${ED()}.getStatus() === 'ok'`);
    const passed = await current();
    check(
      'a style given to a group that is not drawn reaches what it holds',
      passed.nodes
        .filter(n => n.group === fid)
        .every(n => n.style?.fill === 'teal') &&
        passed.groups?.[0]?.style?.fill === 'amber' &&
        (await nodeOf('c'))?.style === undefined
    );
    await key('z', 'KeyZ', 90, MODG);
    await key('z', 'KeyZ', 90, MODG);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 1`
    );
    check(
      'two undos give the frame back',
      (await current()).groups?.[0]?.frame === undefined
    );

    // The third story: a background box and the boxes on it grouped.
    await load({ ...BOARD, nodes: [BACK, ...BOARD.nodes] });
    const tl = await at(BACK.x - 12, BACK.y - 12);
    const br = await at(BACK.x + BACK.w + 12, BACK.y + BACK.h + 12);
    await drag(tl, br, 6);
    check(
      'a rectangle round the background takes it and the boxes on it',
      sameSel(await now(), ['back', 'a', 'b', 'c', 'ab', 'bc'], null),
      JSON.stringify(await now())
    );
    await key('g', 'KeyG', 71, MODG);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const board = await current();
    const bg = board.groups?.[0]?.id ?? '';
    check(
      'grouped, nothing new is drawn and the four are one group',
      (await groupItems()) === 0 &&
        board.groups?.length === 1 &&
        board.groups[0]?.frame === false &&
        ['back', 'a', 'b', 'c'].every(
          id => board.nodes.find(n => n.id === id)?.group === bg
        )
    );
    await click(await at(BACK.x + 20, BACK.y + 20));
    check(
      'a click on the background box selects the group',
      sameSel(await now(), [bg], null)
    );
    const before = await current();
    const from = await at(BACK.x + 20, BACK.y + 20);
    await drag(from, { x: from.x + 60, y: from.y + 40 }, 8, {
      modifiers: EXACT,
    });
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const after = await current();
    const moved = (id: string) => {
      const p = before.nodes.find(n => n.id === id);
      const q = after.nodes.find(n => n.id === id);
      return { dx: (q?.x ?? 0) - (p?.x ?? 0), dy: (q?.y ?? 0) - (p?.y ?? 0) };
    };
    const d0 = moved('back');
    check(
      'a drag on the background box moves all four together',
      d0.dx > 0 &&
        d0.dy > 0 &&
        ['a', 'b', 'c'].every(
          id => JSON.stringify(moved(id)) === JSON.stringify(d0)
        ) &&
        JSON.stringify(moved('out')) === '{"dx":0,"dy":0}',
      JSON.stringify({ back: d0, a: moved('a'), out: moved('out') })
    );
    const order = await evaluate<string[]>(
      `${ED()}.getScene().items.filter(i => i.id !== undefined).map(i => i.part + ':' + i.id)`
    );
    check(
      'with the lines still above the background box',
      order.indexOf('node:back') >= 0 &&
        order.indexOf('node:back') < order.indexOf('edge:ab') &&
        after.nodes.find(n => n.id === 'back')?.backdrop === true
    );
    await pictureBoth('group-with-background');

    // Working inside: the member under the pointer, alone, kept in.
    const cAt = await centerOf('c');
    await dbl(cAt);
    check(
      'a double click goes inside at the member under the pointer',
      sameSel(await now(), ['c'], bg)
    );
    const c0 = await nodeOf('c');
    await drag(cAt, { x: cAt.x + 30, y: cAt.y + 90 }, 6, { modifiers: EXACT });
    await settle();
    const c1 = await nodeOf('c');
    check(
      'the next drag moves that member alone, and it stays in the group',
      (c1?.y ?? 0) > (c0?.y ?? 0) &&
        c1?.group === bg &&
        JSON.stringify(await nodeOf('a')) ===
          JSON.stringify(after.nodes.find(n => n.id === 'a'))
    );
    await click(await centerOf('a'));
    check(
      'inside, a click selects another member alone',
      sameSel(await now(), ['a'], bg)
    );
    const backAt = await at(BACK.x + 70, BACK.y + 50);
    await click(backAt);
    check(
      'and a click on the background box selects it alone',
      sameSel(await now(), ['back'], bg)
    );
    const b0 = await nodeOf('back');
    await drag(backAt, { x: backAt.x + 20, y: backAt.y + 10 }, 4, {
      modifiers: EXACT,
    });
    await settle();
    const b1 = await nodeOf('back');
    check(
      'inside, the background box is dragged alone and stays behind the lines',
      (b1?.x ?? 0) > (b0?.x ?? 0) &&
        JSON.stringify(await nodeOf('a')) ===
          JSON.stringify(after.nodes.find(n => n.id === 'a')) &&
        b1?.backdrop === true &&
        b1.group === bg
    );
    await click(await centerOf('out'));
    check(
      'a click outside the group leaves it',
      sameSel(await now(), ['out'], null)
    );

    // Inside a group with open canvas round its members, the rectangle
    // selects among them; nested groups go one level at a time, by pointer
    // and by key.
    await load({
      ...BOARD,
      groups: [
        { id: 'outer', frame: false },
        { id: 'inner', frame: false, group: 'outer' },
      ],
      nodes: BOARD.nodes.map(n =>
        n.id === 'a' || n.id === 'b'
          ? { ...n, group: 'inner' }
          : n.id === 'c'
            ? { ...n, group: 'outer' }
            : n
      ),
    });
    await click(await centerOf('a'));
    check(
      'nested: a click selects the outermost group',
      sameSel(await now(), ['outer'], null)
    );
    await dbl(await centerOf('a'));
    check(
      'one double click goes one level in',
      sameSel(await now(), ['inner'], 'outer')
    );
    await dbl(await centerOf('a'));
    check('and another one level more', sameSel(await now(), ['a'], 'inner'));
    const ga = (await geometry()).nodes.find(n => n.id === 'a');
    await drag(
      await at((ga?.x ?? 0) - 20, (ga?.y ?? 0) - 30),
      await at((ga?.x ?? 0) + (ga?.w ?? 0) + 330, (ga?.y ?? 0) + 90),
      5
    );
    check(
      'inside, the rectangle selects among the members',
      sameSel(await now(), ['a', 'b', 'ab'], 'inner'),
      JSON.stringify(await now())
    );
    await key('Escape', 'Escape', 27);
    check(
      'Escape goes out one level',
      sameSel(await now(), ['inner'], 'outer')
    );
    await key('Escape', 'Escape', 27);
    check('and one more', sameSel(await now(), ['outer'], null));
    await key('Enter', 'Enter', 13, ALT);
    check(
      'Alt+Enter goes inside as a double click does',
      (await now()).entered === 'outer'
    );
    await key('Enter', 'Enter', 13, ALT | SHIFT);
    check(
      'Alt+Shift+Enter comes out to the group',
      sameSel(await now(), ['outer'], null)
    );
    await dbl(await centerOf('a'));
    await click(await at(520, 330));
    check(
      'a click on open canvas goes all the way out',
      sameSel(await now(), [], null)
    );
    const ok = await evaluate<boolean>(
      `${ED()}.perform({ type: 'selectContents' })`
    );
    check(
      'selecting contents with nothing selected does nothing',
      ok === false
    );
    await evaluate(`${STORE()}.select(['outer'])`);
    await evaluate(`${ED()}.perform({ type: 'selectContents' })`);
    check(
      'select contents enters a group and selects what it holds',
      sameSel(await now(), ['inner', 'c'], 'outer')
    );

    check(
      'no console errors from groups and frames',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
