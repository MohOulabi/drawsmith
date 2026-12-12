import { SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, TextRun } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** A label in several looks, typed where it is drawn. */
const RICH_DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    {
      id: 'rich',
      label: 'Orders API v2',
      labelRuns: [{ text: 'Orders', fontWeight: 700 }, { text: ' API v2' }],
      x: 0,
      y: 0,
      w: 220,
      h: 90,
    },
    { id: 'plain', label: 'Billing', x: 320, y: 0, w: 160, h: 60 },
    {
      id: 'arabic',
      label: 'تطبيق الطلبات',
      labelRuns: [
        { text: 'تط' },
        { text: 'بي', fontWeight: 700 },
        { text: 'ق الطلبات' },
      ],
      x: 0,
      y: 160,
      w: 220,
      h: 70,
    },
  ],
  edges: [],
};

/** Editing a label in several looks: the field shows each look while it
 *  is typed, takes the chords, a link and a paste with formatting. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    need,
    until,
    ED,
    STORE,
    ready,
    key,
    lineEnd,
    ORIGIN,
    check,
    checks,
    ENGINE,
    errors,
  } = page;
  console.log('\nrich text');
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editor draws the sample again', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  const errorsBefore = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(RICH_DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 3`);
  await settle();
  const apple = await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  );
  const MODKEY = apple ? 4 : 2;
  const FIELD = "document.querySelector('.drawsmith-text-field')";
  const runsOf = (id: string) =>
    evaluate<TextRun[] | null>(
      `${STORE()}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(id)})?.labelRuns ?? null`
    );
  const labelOf = (id: string) =>
    evaluate<string>(
      `${STORE()}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(id)})?.label ?? ''`
    );
  const open = async (id: string) => {
    await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(`!!${FIELD}`);
  };
  const commit = async () => {
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(`!${FIELD}`);
    await settle();
  };
  /** The drawn label's lines: each line's width on screen. */
  const drawnLines = (id: string) =>
    evaluate<number[]>(`(() => {
      const texts = [...document.querySelectorAll('[data-drawsmith-part=node][data-drawsmith-id="${id}"] text')];
      return texts.map(t => Math.round(t.getBoundingClientRect().width * 10) / 10);
    })()`);
  /** The field's lines as the browser lays them out: each line's width
   *  on screen, read from the boxes of its characters. */
  const fieldLines = () =>
    evaluate<number[]>(`(() => {
      const f = ${FIELD};
      const range = document.createRange();
      range.selectNodeContents(f);
      const rows = new Map();
      for (const r of range.getClientRects()) {
        if (r.width === 0) continue;
        const key = Math.round(r.top);
        const row = rows.get(key) ?? { l: Infinity, r: -Infinity };
        row.l = Math.min(row.l, r.left);
        row.r = Math.max(row.r, r.right);
        rows.set(key, row);
      }
      return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => Math.round((r.r - r.l) * 10) / 10);
    })()`);
  /** The look of the field's text at a word: the computed style of the
   *  element holding it. */
  const lookAt = (word: string) =>
    evaluate<{ weight: string; style: string; line: string } | null>(`(() => {
      const f = ${FIELD};
      const walk = document.createTreeWalker(f, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        if (n.data.includes(${JSON.stringify(word)})) {
          const cs = getComputedStyle(n.parentElement);
          return { weight: cs.fontWeight, style: cs.fontStyle, line: cs.textDecorationLine };
        }
      return null;
    })()`);
  /** Runs as text, each run's fields in one order. */
  const said = (runs: TextRun[] | null) =>
    JSON.stringify(
      runs?.map(r => Object.fromEntries(Object.entries(r).sort()))
    );
  const sameLines = (a: number[], b: number[]) =>
    a.length === b.length && a.every((w, i) => Math.abs(w - (b[i] ?? 0)) <= 1);

  // A label in several looks opens in a field that draws them. The
  // drawing is read once it holds still, two readings a frame apart the
  // same with the view unchanged, so a picture still settling after the
  // load is never what the field is held to.
  const zoomNow = () => evaluate<number>(`${ED()}.viewport.get().zoom`);
  let drawn = await drawnLines('rich');
  let drawnZoom = await zoomNow();
  for (let i = 0; i < 20; i++) {
    await settle();
    const again = await drawnLines('rich');
    const zoom = await zoomNow();
    const still = sameLines(again, drawn) && zoom === drawnZoom;
    drawn = again;
    drawnZoom = zoom;
    if (still) break;
  }
  await open('rich');
  const kind = await evaluate<{
    editable: string;
    role: string | null;
    name: string | null;
    focused: boolean;
  }>(
    `(() => { const f = ${FIELD}; return { editable: f.contentEditable, role: f.getAttribute('role'), name: f.getAttribute('aria-label'), focused: document.activeElement === f }; })()`
  );
  check(
    'a label in several looks opens in a field edited as plain text, named and focused',
    kind.editable !== 'false' &&
      kind.role === 'textbox' &&
      !!kind.name &&
      kind.focused,
    JSON.stringify(kind)
  );
  check(
    'its bold word is drawn bold in the field',
    (await lookAt('Orders'))?.weight === '700',
    JSON.stringify(await lookAt('Orders'))
  );
  const shown = await fieldLines();
  const shownZoom = await zoomNow();
  check(
    'the field breaks and measures its lines as the drawing does',
    sameLines(shown, drawn),
    `field ${shown.join(', ')} at zoom ${shownZoom}; drawn ${drawn.join(', ')} at zoom ${drawnZoom}`
  );

  // Typed text, then a chord over it: italic shows while the field is
  // open.
  await lineEnd();
  await browser.insertText(' beta');
  await settle();
  const typed = await evaluate<string | null>(`${FIELD}?.textContent ?? null`);
  check(
    'typed text goes into the field at the caret',
    typed === 'Orders API v2 beta',
    JSON.stringify(typed)
  );
  for (let i = 0; i < 4; i++) await key('ArrowLeft', 'ArrowLeft', 37, SHIFT);
  await key('i', 'KeyI', 73, MODKEY);
  check(
    'Mod+I slants the selected word in the open field',
    (await lookAt('beta'))?.style === 'italic' &&
      (await evaluate<boolean>(`!!${FIELD}`)),
    JSON.stringify(await lookAt('beta'))
  );
  const selected = await evaluate<string>('String(document.getSelection())');
  check(
    'and the selection stays on it',
    selected === 'beta',
    JSON.stringify(selected)
  );

  // A link over the selection, from the small field Mod+K opens.
  await key('k', 'KeyK', 75, MODKEY);
  const linkOpen = await until(
    "document.activeElement?.classList.contains('drawsmith-link-field') === true"
  );
  check('Mod+K asks for the address in a field of its own', linkOpen);
  await browser.insertText('javascript:alert(1)');
  await key('Enter', 'Enter', 13, 0, { text: '\r' });
  check(
    'an address the link guard refuses is not taken',
    await evaluate<boolean>(
      "document.querySelector('.drawsmith-link-field')?.getAttribute('aria-invalid') === 'true'"
    )
  );
  await evaluate(
    "(() => { const i = document.querySelector('.drawsmith-link-field'); i.select(); })()"
  );
  await browser.insertText('https://example.com/beta');
  await key('Enter', 'Enter', 13, 0, { text: '\r' });
  check(
    'a good one is taken and the caret goes back to the text',
    await until(
      `!document.querySelector('.drawsmith-link-field') && document.activeElement === ${FIELD}`
    )
  );

  // Pasted HTML: its bold and underline come with it, nothing else. The
  // paste is the page's own event, never the clipboard's.
  await lineEnd();
  await evaluate(`(() => {
    const data = new DataTransfer();
    data.setData('text/plain', ' new');
    data.setData('text/html', '<span style="color:red"> <u>new</u></span>');
    ${FIELD}.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  })()`);
  await settle();
  const pasted = await evaluate<string>(`${FIELD}.textContent`);
  if (pasted === 'Orders API v2 beta') {
    checks.notDriven(
      'a paste with an underline keeps it in the open field',
      'a paste event made by the page carries no clipboard data here'
    );
  } else
    check(
      'a paste with an underline keeps it in the open field',
      pasted === 'Orders API v2 beta new' &&
        (await lookAt('new'))?.line === 'underline',
      `${pasted} ${JSON.stringify(await lookAt('new'))}`
    );

  // Mod+Z goes back a step of the field's own: the paste.
  await key('z', 'KeyZ', 90, MODKEY);
  check(
    'Mod+Z takes back the field’s last step',
    (await evaluate<string>(`${FIELD}.textContent`)) === 'Orders API v2 beta'
  );
  await commit();
  const saved = await runsOf('rich');
  check(
    'the label is saved with its looks and its link',
    (await labelOf('rich')) === 'Orders API v2 beta' &&
      said(saved) ===
        said([
          { text: 'Orders', fontWeight: 700 },
          { text: ' API v2 ' },
          { text: 'beta', italic: true, link: 'https://example.com/beta' },
        ]),
    JSON.stringify(saved)
  );
  const again = await drawnLines('rich');
  await open('rich');
  const field = await fieldLines();
  check(
    'opened again, its lines match the drawing',
    sameLines(field, again),
    `field ${field.join(', ')}; drawn ${again.join(', ')}`
  );
  await key('Escape', 'Escape', 27);
  await need(`!${FIELD}`);

  // A plain label is typed in the textarea until it gets a look.
  await open('plain');
  check(
    'a label in one look opens in the textarea',
    await evaluate<boolean>(`${FIELD} instanceof HTMLTextAreaElement`)
  );
  // The caret before "ing", then "Bill" selected.
  await lineEnd();
  for (let i = 0; i < 3; i++) await key('ArrowLeft', 'ArrowLeft', 37, 0);
  for (let i = 0; i < 4; i++) await key('ArrowLeft', 'ArrowLeft', 37, SHIFT);
  await key('b', 'KeyB', 66, MODKEY);
  const switched = await evaluate<{ rich: boolean; focused: boolean }>(
    `(() => { const f = ${FIELD}; return { rich: f.getAttribute('role') === 'textbox', focused: document.activeElement === f }; })()`
  );
  check(
    'Mod+B there turns it into the field that shows looks, focus kept',
    switched.rich && switched.focused,
    JSON.stringify(switched)
  );
  check(
    'and its selected word is bold in it at once',
    (await lookAt('Bill'))?.weight === '700',
    JSON.stringify(await lookAt('Bill'))
  );
  await lineEnd();
  await browser.insertText('s');
  await settle();
  check(
    'typing goes on where the caret was',
    (await evaluate<string>(`${FIELD}.textContent`)) === 'Billings'
  );
  await commit();
  check(
    'and the label is saved bold where it was made bold',
    said(await runsOf('plain')) ===
      said([{ text: 'Bill', fontWeight: 700 }, { text: 'ings' }]),
    JSON.stringify(await runsOf('plain'))
  );

  // Arabic, with a bold stretch inside a word.
  const arDrawn = await drawnLines('arabic');
  await open('arabic');
  const ar = await evaluate<{ rtl: boolean; text: string }>(
    `(() => { const f = ${FIELD}; return { rtl: f.matches(':dir(rtl)'), text: f.textContent }; })()`
  );
  check(
    'an Arabic label opens right to left with its text whole',
    ar.rtl && ar.text === 'تطبيق الطلبات',
    JSON.stringify(ar)
  );
  const arField = await fieldLines();
  check(
    'and its line, bold mid-word, is as wide as the drawn one',
    sameLines(arField, arDrawn),
    `field ${arField.join(', ')}; drawn ${arDrawn.join(', ')}`
  );
  await key('Escape', 'Escape', 27);
  await need(`!${FIELD}`);
  check(
    `no console errors while editing rich text (${ENGINE})`,
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
