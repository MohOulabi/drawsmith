// The code blocks of the docs, driven in the browser: a folded run of
// imports opens by key, a note opens by key and closes with Escape giving
// focus back to its marker, Copy copies the file as the reader writes it,
// pointing at lines from the prose shows them inside the code box and
// leaves the page where it was, every file of an example is in the page
// for a reader with no script and on paper, and no block is wider than a
// phone. Pictures of the three examples that show it are taken light and
// dark, at a desktop's width and a phone's.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Driver } from '@drawsmith/checks/browser';
import { readNotation } from '../lib/code-notation.ts';

const HERE = join(import.meta.dir, '..');

const ENTER = { key: 'Enter', code: 'Enter', keyCode: 13 };
const ESCAPE = { key: 'Escape', code: 'Escape', keyCode: 27 };

type Check = (name: string, ok: boolean, detail?: string) => void;

/** The pages the checks open, and what each shows. */
const NOTES_PAGE = '/docs/guides/diagram';
const FOLDER_PAGE = '/docs/guides/save-and-load';
const LINES_PAGE = '/docs/guides/custom-layout';

/** A selector as an expression in the page. */
function q(selector: string): string {
  return `document.querySelector(${JSON.stringify(selector)})`;
}

async function press(browser: Driver, key: typeof ENTER): Promise<void> {
  await browser.key('down', key, 0, key === ENTER ? { text: '\r' } : {});
  await browser.key('up', key);
}

/** Puts keyboard focus on an element without scrolling the page. */
async function focus(browser: Driver, selector: string): Promise<boolean> {
  return browser.evaluate<boolean>(`(() => {
    const el = ${q(selector)};
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true, focusVisible: true });
    return document.activeElement === el;
  })()`);
}

/** Stands in for the clipboard, inside the page only, so Copy can be
 *  read back with nothing written to the machine's clipboard. */
const FAKE_CLIPBOARD = `(() => {
  window.__copied = null;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async text => { window.__copied = text; } },
  });
  return true;
})()`;

export async function checkCodeBlocks(
  browser: Driver,
  open: (path: string) => Promise<void>,
  check: Check,
  pictures: string
): Promise<void> {
  // A note, by key: Enter opens it, Escape closes it, focus comes back.
  await open(NOTES_PAGE);
  const marker =
    'section[data-example="show-in-react"] [data-tab="app/order-flow.tsx"] button.code-note[data-note="1"]';
  const focused = await focus(browser, marker);
  const before = await browser.evaluate<number>('scrollY');
  await press(browser, ENTER);
  await Bun.sleep(300);
  const opened = await browser.evaluate<string | null>(
    `document.querySelector('[data-note-pop="1"]')?.textContent ?? null`
  );
  const tinted = await browser.evaluate<boolean>(
    `Boolean(${q(marker)}?.closest('.line')?.classList.contains('pointed'))`
  );
  await Bun.sleep(200);
  writeFileSync(join(pictures, 'note-open.png'), await browser.screenshot());
  await press(browser, ESCAPE);
  await Bun.sleep(300);
  const closed = await browser.evaluate<boolean>(
    `!document.querySelector('[data-note-pop="1"]')`
  );
  const back = await browser.evaluate<boolean>(
    `document.activeElement === ${q(marker)}`
  );
  const after = await browser.evaluate<number>('scrollY');
  const file = readNotation(
    readFileSync(
      join(HERE, 'examples/show-in-react/app/order-flow.tsx'),
      'utf8'
    ).replace(/\n$/, '')
  );
  check(
    'a note opens by key on its marker, shows its words and its line, and Escape closes it and gives focus back to the marker, with the page left where it was',
    focused &&
      opened === file.notes[0]?.text &&
      tinted &&
      closed &&
      back &&
      before === after,
    `focused ${focused}, opened ${JSON.stringify(opened)}, line tinted ${tinted}, closed ${closed}, focus back ${back}, scroll ${before} to ${after}`
  );
  const listed = await browser.evaluate<string[]>(
    `[...document.querySelectorAll('section[data-example="show-in-react"] [data-tab="app/order-flow.tsx"] .code-notes li')].map(li => li.textContent.trim())`
  );
  check(
    'the notes are listed under the block, numbered, each with its line',
    listed.length === file.notes.length &&
      file.notes.every((n, i) => listed[i] === `Line ${n.line} ${n.text}`),
    listed.join(' | ')
  );

  // Copy: the whole file as the reader writes it.
  await open(FOLDER_PAGE);
  await browser.evaluate(FAKE_CLIPBOARD);
  const editor =
    'section[data-example="save-and-load"] [data-tab="app/diagrams/[id]/diagram-editor.tsx"]';
  await browser.evaluate(`${q(`${editor} .copy`)}.click()`);
  await Bun.sleep(200);
  const copied = await browser.evaluate<string | null>('window.__copied');
  const source = readFileSync(
    join(HERE, 'examples/save-and-load/app/diagrams/[id]/diagram-editor.tsx'),
    'utf8'
  ).replace(/\n$/, '');
  const expected = readNotation(source).code;
  check(
    'Copy copies the whole file as the reader writes it: no notation, no notes, the folded imports included',
    copied === expected &&
      !/\[!/.test(copied ?? '') &&
      /^'use client';\n\nimport/.test(copied ?? ''),
    copied === null
      ? 'nothing copied'
      : `${copied.length} characters, ${expected.length} expected`
  );

  // The fold, by key.
  const summary = `${editor} details.code-fold > summary`;
  const shut = await browser.evaluate<boolean>(
    `${q(`${editor} details.code-fold`)}?.open === false`
  );
  const words = await browser.evaluate<string>(
    `${q(summary)}?.textContent ?? ''`
  );
  await focus(browser, summary);
  await press(browser, ENTER);
  await Bun.sleep(150);
  const openByKey = await browser.evaluate<boolean>(
    `${q(`${editor} details.code-fold`)}?.open === true`
  );
  check(
    'the imports at the top of a file with marks are folded to one line, and Enter on it opens them',
    shut && /^\d+ imports$/.test(words) && openByKey,
    `shut first ${shut}, "${words}", open after Enter ${openByKey}`
  );
  const tags = await browser.evaluate<string[]>(
    `[...document.querySelectorAll('section[data-example="save-and-load"] .code-tab')].map(t => t.textContent)`
  );
  check(
    'a folder example shows every file at the reader’s path, in its order, with its tag and the stand-in last',
    tags.join(' | ') ===
      'app/diagrams/[id]/diagram-editor.tsxnew | app/diagrams/[id]/page.tsxnew | app/diagrams/page.tsxnew | app/api/diagrams/[id]/route.tsnew | lib/order-flow.json | lib/diagram-store.tsstand-in',
    tags.join(' | ')
  );

  // Pointing at lines, by mouse and by key: the tab opens and the lines
  // come into view inside the code box; the page does not move.
  for (const how of ['mouse', 'key'] as const) {
    await open(LINES_PAGE);
    const example = 'section[data-example="custom-layout"]';
    await browser.evaluate(
      `[...document.querySelectorAll('${example} .code-tab')].find(t => t.firstChild?.textContent === 'app/steps/steps.tsx')?.click()`
    );
    await Bun.sleep(150);
    const button = `button.code-lines[data-lines-file="lib/grid-layout.ts"]`;
    const at = await browser.evaluate<{ x: number; y: number } | null>(`(() => {
      const el = ${q(button)};
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await Bun.sleep(150);
    const from = await browser.evaluate<number>('scrollY');
    if (how === 'mouse' && at) {
      await browser.mouse('down', at);
      await browser.mouse('up', at);
    } else {
      await focus(browser, button);
      await press(browser, ENTER);
    }
    await Bun.sleep(900);
    const shown = await browser.evaluate<{
      tab: string;
      pointed: number[];
      wanted: number[];
      inView: boolean;
      y: number;
    }>(`(() => {
      const el = ${q(button)};
      const wanted = el.dataset.lines.split(' ').map(Number);
      const tab = document.querySelector('${example} .code-tab[data-state="active"]')?.firstChild?.textContent ?? '';
      const panel = document.querySelector('${example} [data-tab="lib/grid-layout.ts"]');
      const pointed = [...panel.querySelectorAll('.line.pointed')].map(l => Number(l.dataset.line));
      const pre = panel.querySelector('pre').getBoundingClientRect();
      const first = panel.querySelector('.line.pointed')?.getBoundingClientRect();
      const inView = Boolean(first) && first.top >= pre.top - 1 && first.bottom <= pre.bottom + 1;
      return { tab, pointed, wanted, inView, y: scrollY };
    })()`);
    if (how === 'mouse')
      writeFileSync(
        join(pictures, 'lines-shown.png'),
        await browser.screenshot()
      );
    check(
      `pointing at lines by ${how} opens the file's tab and brings the marked lines into view inside the code box, and the page does not move`,
      shown.tab === 'lib/grid-layout.ts' &&
        shown.pointed.join() === shown.wanted.join() &&
        shown.wanted.length > 1 &&
        shown.inView &&
        shown.y === from,
      JSON.stringify({ ...shown, from })
    );
  }

  // No script: every file of the folder example is in the page, under
  // its name, and the rule that shows them is there.
  const html = readFileSync(
    join(HERE, 'out', `${FOLDER_PAGE.slice(1)}.html`),
    'utf8'
  );
  const panels = [
    'app/diagrams/[id]/diagram-editor.tsx',
    'app/diagrams/[id]/page.tsx',
    'app/diagrams/page.tsx',
    'app/api/diagrams/[id]/route.ts',
    'lib/order-flow.json',
    'lib/diagram-store.ts',
  ].filter(
    f => html.includes(`data-tab="${f}"`) && html.includes(`data-file="${f}"`)
  );
  check(
    'with no script every file of an example is in the page, one after another under its name',
    panels.length === 6 &&
      html.includes('<noscript>') &&
      html.includes('readDiagram') &&
      html.includes('writeDiagram'),
    `${panels.length} of 6 files`
  );

  // On paper: the folds are open, every file and the notes are shown.
  if (browser.send) {
    await open(FOLDER_PAGE);
    await browser.send('Emulation.setEmulatedMedia', { media: 'print' });
    await Bun.sleep(200);
    const printed = await browser.evaluate<{
      foldOpen: boolean;
      panels: number;
      notes: boolean;
    }>(`(() => {
      const ex = document.querySelector('section[data-example="save-and-load"]');
      const folded = ex.querySelector('details.code-fold .line');
      return {
        foldOpen: Boolean(folded) && folded.getBoundingClientRect().height > 0,
        panels: [...ex.querySelectorAll('[role=tabpanel]')].filter(p => p.getBoundingClientRect().height > 0).length,
        notes: [...ex.querySelectorAll('.code-notes')].some(n => n.getBoundingClientRect().height > 0),
      };
    })()`);
    await browser.send('Emulation.setEmulatedMedia', { media: '' });
    check(
      'in print every fold is open, every file is shown and the notes are listed',
      printed.foldOpen && printed.panels === 6 && printed.notes,
      JSON.stringify(printed)
    );
    const onScreen = await browser.evaluate<number>(
      `[...document.querySelectorAll('section[data-example="save-and-load"] [role=tabpanel]')].filter(p => p.getBoundingClientRect().height > 0).length`
    );
    check(
      'on screen only the chosen tab of an example is shown',
      onScreen === 1,
      `${onScreen} shown`
    );
  }

  // Pictures, light and dark, at a desktop's width and a phone's; and
  // at a phone's width no block is wider than the page.
  const pages = [
    { path: NOTES_PAGE, example: 'show-in-react', name: 'single-file' },
    { path: FOLDER_PAGE, example: 'save-and-load', name: 'folder' },
    { path: LINES_PAGE, example: 'custom-layout', name: 'lines' },
  ];
  const wide: string[] = [];
  for (const screen of ['desktop', 'phone'] as const) {
    if (screen === 'phone')
      await browser.setScreen({
        width: 390,
        height: 900,
        scale: 2,
        mobile: true,
      });
    for (const mode of ['light', 'dark'] as const) {
      await browser.emulateMedia({ colorScheme: mode });
      for (const page of pages) {
        await open(page.path);
        await browser.evaluate(
          `(document.documentElement.classList.toggle('dark', ${mode === 'dark'}), document.documentElement.classList.toggle('light', ${mode === 'light'}), true)`
        );
        const clip = await browser.evaluate<{
          x: number;
          y: number;
          width: number;
          height: number;
          over: string[];
        }>(`(() => {
          const ex = document.querySelector('section[data-example="${page.example}"]');
          const code = ex.querySelector('.code-tabs');
          code.scrollIntoView({ block: 'start' });
          const r = code.getBoundingClientRect();
          const over = [...document.querySelectorAll('.example, .code-block, .code-tabs, .code-foot')]
            .filter(el => el.getBoundingClientRect().right > innerWidth + 0.5)
            .map(el => el.className);
          if (document.documentElement.scrollWidth > innerWidth) over.push('the page');
          // The clip is in the page's own coordinates, not the window's.
          const top = Math.max(0, r.top);
          return { x: Math.max(0, r.left) + scrollX, y: top + scrollY, width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight - top), over };
        })()`);
        if (screen === 'phone')
          for (const o of clip.over) wide.push(`${page.path} ${mode}: ${o}`);
        await Bun.sleep(200);
        writeFileSync(
          join(pictures, `${page.name}-${screen}-${mode}.png`),
          await browser.screenshot(
            { x: clip.x, y: clip.y, width: clip.width, height: clip.height },
            screen === 'phone' ? 2 : 1
          )
        );
      }
    }
  }
  await browser.setScreen(null);
  await browser.emulateMedia({ colorScheme: null });
  check(
    'at a phone’s width no code block, list under it or example is wider than the page',
    wide.length === 0,
    wide.slice(0, 6).join(', ')
  );
}
