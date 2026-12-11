// Typing in a cell of a table or a class box: with a row selected, F2
// opens a field over the cell, typing starts the first cell, Enter writes
// the cell and draws it, Tab goes on to the next, undo takes it back, and
// an Arabic member is typed right to left over where it is drawn.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/cells.ts                  (from examples/react-vite)
//   bun scripts/edit/cells.ts --engine webkit

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const TABLE: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 'orders',
      label: 'Orders',
      x: 0,
      y: 0,
      compartments: [['PK\tid\tbigint', '\temail\ttext', '\ttotal\tnumeric']],
    },
  ],
  edges: [],
};

/* An entity whose rows are written in the older one-line form. */
const ONE_LINE: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 'users',
      label: 'Users',
      x: 0,
      y: 0,
      compartments: [['id', 'email']],
    },
  ],
  edges: [],
};

const ARABIC: DiagramDoc = {
  version: 1,
  kind: 'class',
  nodes: [
    {
      id: 'account',
      label: 'حساب',
      x: 0,
      y: 0,
      compartments: [['+المالك', '+الرصيد'], ['+افتح()']],
    },
  ],
  edges: [],
};

type Box = { left: number; right: number; top: number; bottom: number };

/** Typing in cells of a table and of a class box. */
export async function run(page: EditPage): Promise<void> {
  const { browser, evaluate, settle, need, until, key, ED, STORE } = page;
  const { ORIGIN, check, ready, shotPair } = page;

  console.log('\ntyping in the cells of a table');

  await browser.goto(`${ORIGIN}/edit.html`);
  check('the page is drawn for typing in cells', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  const apple = await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  );
  const MODKEY = apple ? 4 : 2;
  const FIELD = "document.querySelector('.drawsmith-text-field')";

  /** Loads `doc` at a readable zoom, the canvas focused. */
  async function load(doc: DiagramDoc): Promise<void> {
    await evaluate(`${STORE()}.load(${JSON.stringify(doc)})`);
    await need(`${ED()}.getGeometry()?.nodes.length === 1`);
    await evaluate(`${ED()}.viewport.set({ x: 160, y: 140, zoom: 1.5 })`);
    await evaluate(
      "document.querySelector('.edit-canvas svg').focus({ preventScroll: true })"
    );
    await settle();
  }

  /** The screen box of the drawn words `text` in node `id`, or null when
   *  they are not drawn. */
  const drawn = (id: string, text: string) =>
    evaluate<Box | null>(`(() => {
      const t = [...document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id="${id}"] text')]
        .find(t => t.textContent === ${JSON.stringify(text)});
      if (!t) return null;
      const r = t.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    })()`);
  /** The open field: its words, name, direction and screen box. */
  const field = () =>
    evaluate<(Box & { value: string; name: string; rtl: boolean }) | null>(
      `(() => { const t = ${FIELD}; if (!t) return null; const r = t.getBoundingClientRect(); return { value: t.value, name: t.getAttribute('aria-label'), rtl: t.matches(':dir(rtl)'), left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`
    );
  /** The selected row's band as the overlay draws it. */
  const band = () =>
    evaluate<Box | null>(`(() => {
      const b = document.querySelector('[data-drawsmith-overlay="selectedRow"]');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    })()`);
  const rows = (id: string) =>
    evaluate<string[]>(
      `JSON.parse(JSON.stringify(${STORE()}.getState().doc.nodes.find(n => n.id === '${id}').compartments.flat()))`
    );
  const selectRow = (id: string, compartment: number, row: number) =>
    evaluate(
      `${STORE()}.select(['${id}'], { row: { id: '${id}', compartment: ${compartment}, row: ${row} } })`
    );
  const text = async (value: string) => {
    await evaluate(`(() => { const t = ${FIELD}; t.select(); })()`);
    await browser.insertText(value);
    await settle();
  };

  await load(TABLE);
  await selectRow('orders', 0, 1);
  await settle();
  const emailBefore = await drawn('orders', 'email');
  const typeBefore = await drawn('orders', 'text');
  const keyBefore = await evaluate<number>(
    `${STORE()}.getState().history.undo.length`
  );

  // A typed character opens the first cell with it.
  await key('U', 'KeyU', 85, 8);
  await until(`${FIELD}?.value === 'U'`);
  const first = await field();
  const rowBand = await band();
  check(
    'a typed character opens a field holding it over the first cell of the row',
    first?.value === 'U' &&
      first.name === 'Edit cell 1 of row 2 of Orders' &&
      !!rowBand &&
      first.top >= rowBand.top - 4 &&
      first.bottom <= rowBand.bottom + 4 &&
      !!emailBefore &&
      first.right <= emailBefore.left + 2,
    JSON.stringify({ first, rowBand, emailBefore })
  );
  await key('Escape', 'Escape', 27);
  await until(`!${FIELD}`);
  check(
    'Escape takes it away, changing nothing, the row still selected',
    (await rows('orders'))[1] === '\temail\ttext' &&
      (await evaluate<boolean>(`${STORE()}.getState().row?.row === 1`)),
    JSON.stringify(await rows('orders'))
  );

  // F2 opens the cell clicked: the name cell.
  await evaluate(
    `${STORE()}.select(['orders'], { row: { id: 'orders', compartment: 0, row: 1, column: 1 } })`
  );
  await settle();
  await key('F2', 'F2', 113);
  await until(`${FIELD}?.value === 'email'`);
  const over = await field();
  check(
    'F2 opens a field over the cell, where its words start, short of the next cell',
    !!over &&
      !!emailBefore &&
      !!typeBefore &&
      Math.abs(over.left - emailBefore.left) <= 6 &&
      over.right <= typeBefore.left + 2 &&
      over.top <= emailBefore.top + 2 &&
      over.bottom >= emailBefore.bottom - 2,
    JSON.stringify({ over, emailBefore, typeBefore })
  );
  check(
    'and the drawn words of that cell are hidden under it',
    (await drawn('orders', 'email')) === null &&
      (await drawn('orders', 'text')) !== null
  );
  await shotPair('cell-open');
  await text('contact_email');
  await key('Enter', 'Enter', 13);
  await until(`!${FIELD}`);
  check(
    'Enter writes the cell as one undo step, the row still selected',
    (await rows('orders'))[1] === '\tcontact_email\ttext' &&
      (await evaluate<number>(`${STORE()}.getState().history.undo.length`)) ===
        keyBefore + 1 &&
      (await evaluate<boolean>(`${STORE()}.getState().row?.row === 1`)),
    JSON.stringify(await rows('orders'))
  );
  check(
    'and the row is drawn with the new words',
    await until(
      `[...document.querySelectorAll('.edit-canvas svg [data-drawsmith-id="orders"] text')].some(t => t.textContent === 'contact_email')`
    )
  );

  // Tab goes on to the next cell, and Shift+Tab back.
  await key('F2', 'F2', 113);
  await until(`${FIELD}?.value === 'contact_email'`);
  await key('Tab', 'Tab', 9);
  await until(`${FIELD}?.value === 'text'`);
  const next = await field();
  const typeNow = await drawn('orders', 'numeric');
  check(
    'Tab writes the cell and opens the next one, over its column',
    next?.name === 'Edit cell 3 of row 2 of Orders' &&
      !!typeNow &&
      Math.abs(next.left - typeNow.left) <= 6,
    JSON.stringify({ next, typeNow })
  );
  await text('varchar');
  await key('Tab', 'Tab', 9, 8);
  await until(`${FIELD}?.value === 'contact_email'`);
  check(
    'Shift+Tab writes it and goes back',
    (await rows('orders'))[1] === '\tcontact_email\tvarchar'
  );
  await key('Escape', 'Escape', 27);
  await until(`!${FIELD}`);

  // Undo, from the canvas, takes the last cell back.
  await evaluate(
    "document.querySelector('.edit-canvas svg').focus({ preventScroll: true })"
  );
  await key('z', 'KeyZ', 90, MODKEY);
  check(
    'undo takes the cell back, and the drawing shows it',
    (await rows('orders'))[1] === '\tcontact_email\ttext' &&
      (await until(
        `[...document.querySelectorAll('.edit-canvas svg [data-drawsmith-id="orders"] text')].some(t => t.textContent === 'text')`
      )),
    JSON.stringify(await rows('orders'))
  );

  console.log('\ntyping in an entity row written as one line');
  await load(ONE_LINE);
  await evaluate(
    `${STORE()}.select(['users'], { row: { id: 'users', compartment: 0, row: 0, column: 1 } })`
  );
  await settle();
  await key('F2', 'F2', 113);
  await until(`${FIELD}?.value === 'id'`);
  check(
    'F2 opens its words as its name, one of the four cells the panel shows',
    (await field())?.name === 'Edit cell 2 of row 1 of Users'
  );
  await key('Tab', 'Tab', 9, 8);
  await until(`${FIELD}?.value === ''`);
  check(
    'Shift+Tab reaches its key, the words still drawn beside the field',
    (await field())?.name === 'Edit cell 1 of row 1 of Users' &&
      (await drawn('users', 'id')) !== null
  );
  await text('PK');
  await key('Tab', 'Tab', 9);
  await until(`${FIELD}?.value === 'id'`);
  await key('Tab', 'Tab', 9);
  await until(`${FIELD}?.value === ''`);
  await text('bigint');
  await key('Enter', 'Enter', 13);
  await until(`!${FIELD}`);
  check(
    'its key and type are written, the rows in the table form',
    JSON.stringify(await rows('users')) ===
      JSON.stringify(['PK\tid\tbigint', '\temail']),
    JSON.stringify(await rows('users'))
  );
  check(
    'and drawn as cells',
    await until(
      `['PK', 'id', 'bigint'].every(w => [...document.querySelectorAll('.edit-canvas svg [data-drawsmith-id="users"] text')].some(t => t.textContent === w))`
    )
  );

  console.log('\ntyping in an Arabic class member');
  await load(ARABIC);
  await selectRow('account', 0, 1);
  await settle();
  const words = await drawn('account', '+الرصيد');
  await key('F2', 'F2', 113);
  await until(`${FIELD}?.value === '+الرصيد'`);
  const rtl = await field();
  check(
    'the field over an Arabic member reads right to left and ends where its words end',
    !!rtl && rtl.rtl && !!words && Math.abs(rtl.right - words.right) <= 6,
    JSON.stringify({ rtl, words })
  );
  await shotPair('cell-arabic');
  await text('+الرصيد: مال');
  await key('Enter', 'Enter', 13);
  await until(`!${FIELD}`);
  check(
    'Enter writes the member',
    (await rows('account'))[1] === '+الرصيد: مال',
    JSON.stringify(await rows('account'))
  );
  check(
    'and it is drawn',
    await until(
      `[...document.querySelectorAll('.edit-canvas svg [data-drawsmith-id="account"] text')].some(t => t.textContent === '+الرصيد: مال')`
    )
  );
}

if (import.meta.main) await runAlone(run);
