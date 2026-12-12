// Builds the gallery, serves it, and drives what is new about exporting
// from its editor page: the editor's `onExported`, told of each file that
// leaves and never of a preview; Mermaid's diagram type, each type with
// what it leaves out and the best chosen first, in English and Arabic;
// the dialog's settings kept by the page (`?keepexport`) across a reload,
// with nothing written into the document; and an export panel of the
// page's own on `useExport` (`?ownexport`), opened by the bar's Export
// button, listing the exporters in force as data, making files through
// `onExport` (`?refuse=mermaid` refusing one format, which the editor's
// own dialog then refuses too) and telling `onExported` on Save.
// Pictures go to the folder given with --pictures (or a temporary one).
//
//   bun scripts/check-export-hook.ts                (from gallery)
//   bun scripts/check-export-hook.ts --engine webkit

import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { MERMAID_WRITE_TYPES, toMermaid } from '@drawsmith/core/mermaid/write';
import { EDITOR_LABELS } from '@drawsmith/registry/src/components/editor/labels.tsx';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import { editorPage, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: export hook check SKIPPED`);
  process.exit(0);
}
const pictures =
  argument('pictures') ??
  mkdtempSync(join(tmpdir(), 'lineweight-export-hook-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight export hook check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
const page = editorPage(browser, server.origin);
const { evaluate, until, need, centreOf, click } = page;

// Every file the dialog saves, caught at its link and never written.
await browser.addInitScript(`(() => {
  window.__urls = new Map();
  window.__saved = [];
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = b => {
    const url = make(b);
    if (b instanceof Blob) window.__urls.set(url, b);
    return url;
  };
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) window.__saved.push({ name: this.download, blob: window.__urls.get(this.href) });
  };
})()`);

const DIALOG = '[data-dialog=export]';
const OWN = '[data-host=own-export]';
const NOTE = '[data-slot=export-choice-note]';

const settle = () =>
  evaluate(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  );

async function shoot(name: string): Promise<void> {
  await settle();
  await Bun.write(
    join(pictures, `${name}.${ENGINE}.png`),
    await browser.screenshot(undefined, 1)
  );
}

async function openDialog(): Promise<boolean> {
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  return until(`!!document.querySelector(${js(DIALOG)})`, 3000);
}

async function closeDialog(): Promise<boolean> {
  await press(browser, KEYS.Escape);
  return until(`!document.querySelector(${js(DIALOG)})`, 3000);
}

async function made(ms = 30_000): Promise<boolean> {
  const done = await until(
    `!!document.querySelector('[data-slot=export-body]') && !document.querySelector('[data-slot=export-body][data-busy]')`,
    ms
  );
  await settle();
  await Bun.sleep(120);
  return done;
}

async function chooseFormat(id: string): Promise<boolean> {
  await click(await centreOf(`${DIALOG} [data-format=${id}]`));
  return made();
}

/** What the page's `onExported` was told, in order. */
function told(): Promise<
  {
    exporter: string;
    scope: string;
    inputs: Record<string, unknown>;
    everyPage: boolean;
    text: string | null;
  }[]
> {
  return evaluate('window.lineweightExported ?? []');
}

/** The Mermaid types the open list offers, each with its note. */
async function offeredTypes(): Promise<
  { value: string; label: string; note: string }[]
> {
  await click(
    await centreOf(`${DIALOG} [data-input=type] [data-slot=select-trigger]`)
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  return evaluate(
    `[...document.querySelectorAll('[data-slot=select-content] [role=option]')].map(o => {
      const note = o.querySelector(${js(NOTE)})?.textContent ?? '';
      return { value: o.dataset.choice, label: o.textContent.replace(note, '').trim(), note };
    })`
  );
}

/** The value shown in Mermaid's type row. */
function typeValue(): Promise<string | null> {
  return evaluate(
    `document.querySelector('${DIALOG} [data-input=type]')?.dataset.value ?? null`
  );
}

async function download(): Promise<number> {
  const before = await evaluate<number>('window.__saved.length');
  await click(await centreOf(`${DIALOG} [data-action=export-download]`));
  await need(`window.__saved.length > ${before}`, 10_000);
  return before;
}

try {
  // onExported: told of a file that leaves, never of a preview.
  console.log('\n-- onExported');
  await page.load('');
  const docBefore = await evaluate<string>(
    `JSON.stringify(${STORE}.getState().doc)`
  );
  await openDialog();
  await chooseFormat('json');
  await chooseFormat('svg');
  await chooseFormat('json');
  const afterPreviews = (await told()).length;
  const n = await download();
  const saved = await evaluate<string>(`window.__saved[${n}].blob.text()`);
  const first = await told();
  check(
    'previews tell onExported nothing; a download tells it once, with the exporter, the scope and the very text saved',
    afterPreviews === 0 &&
      first.length === 1 &&
      first[0]?.exporter === 'json' &&
      first[0]?.scope === 'diagram' &&
      first[0]?.everyPage === false &&
      first[0]?.text === saved,
    `${afterPreviews}; ${JSON.stringify(first.map(t => t.exporter))}`
  );

  // Mermaid's types, each with what it leaves out.
  console.log("\n-- Mermaid's types");
  await chooseFormat('mermaid');
  const startedAt = await typeValue();
  const offered = await offeredTypes();
  await shoot('mermaid-types');
  await press(browser, KEYS.Escape);
  await until('!document.querySelector("[data-slot=select-content]")', 3000);
  const doc = JSON.parse(docBefore) as DiagramDoc;
  const written = toMermaid(doc);
  check(
    "the type list offers types in the writer's order, each named with a note of what it leaves out, and starts at one that leaves out least",
    offered.length > 1 &&
      JSON.stringify(offered.map(o => o.value)) ===
        JSON.stringify(
          MERMAID_WRITE_TYPES.filter(t => offered.some(o => o.value === t))
        ) &&
      offered.every(
        o =>
          o.label ===
            EDITOR_LABELS.mermaidTypes[
              o.value as keyof typeof EDITOR_LABELS.mermaidTypes
            ] &&
          (o.note === EDITOR_LABELS.mermaidTypeWhole ||
            /^leaves out \d+ (element|field)/.test(o.note))
      ) &&
      offered.find(o => o.value === startedAt)?.note ===
        EDITOR_LABELS.mermaidTypeWhole &&
      startedAt === written.type,
    `${startedAt}; ${offered.map(o => `${o.value}: ${o.note}`).join(' | ')}`
  );
  check(
    'some type leaves out what the best keeps, and says so',
    offered.some(o => o.note.startsWith('leaves out ')),
    offered.map(o => o.note).join(' | ')
  );
  const m = await download();
  const mermaidTold = (await told()).at(-1);
  check(
    'downloading Mermaid tells onExported the type it was written as',
    mermaidTold?.exporter === 'mermaid' &&
      mermaidTold.inputs.type === startedAt &&
      mermaidTold.text ===
        (await evaluate<string>(`window.__saved[${m}].blob.text()`)),
    JSON.stringify(mermaidTold?.inputs)
  );
  const violations = (await axeViolations(browser)).map(describeViolation);
  check(
    'axe finds nothing with the dialog open',
    violations.length === 0,
    violations.join('; ')
  );
  await closeDialog();
  check(
    'exporting wrote nothing into the document',
    docBefore ===
      (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`))
  );

  // Arabic notes.
  await page.load('?lang=ar');
  await openDialog();
  await chooseFormat('mermaid');
  const arOffered = await offeredTypes();
  await shoot('mermaid-types-ar');
  await press(browser, KEYS.Escape);
  await closeDialog();
  check(
    "in Arabic each type and its note are in the Arabic dictionary's words",
    arOffered.length === offered.length &&
      arOffered.every(
        o =>
          o.label ===
            EDITOR_LABELS_AR.mermaidTypes[
              o.value as keyof typeof EDITOR_LABELS_AR.mermaidTypes
            ] &&
          (o.note === EDITOR_LABELS_AR.mermaidTypeWhole ||
            o.note.startsWith('يُسقط '))
      ),
    arOffered.map(o => `${o.label}: ${o.note}`).join(' | ')
  );

  // Settings kept by the page across a reload.
  console.log('\n-- settings kept by the host');
  await evaluate('sessionStorage.clear()');
  await page.load('?keepexport');
  await openDialog();
  await chooseFormat('mermaid');
  await click(
    await centreOf(`${DIALOG} [data-input=type] [data-slot=select-trigger]`)
  );
  await need('!!document.querySelector("[data-slot=select-content]")', 3000);
  await settle();
  await click(await centreOf('[data-slot=select-content] [data-choice=state]'));
  await until('!document.querySelector("[data-slot=select-content]")', 3000);
  await made();
  await closeDialog();
  const kept = await evaluate<{
    exporter?: string;
    inputs: Record<string, Record<string, string>>;
  } | null>(
    `JSON.parse(sessionStorage.getItem('lineweight-export-settings') ?? 'null')`
  );
  const keptDoc = await evaluate<string>(
    `JSON.stringify(${STORE}.getState().doc)`
  );
  await page.load('?keepexport');
  await openDialog();
  await made();
  const reopened = {
    format: await evaluate<string | null>(
      `document.querySelector('${DIALOG} [data-format][data-state=checked]')?.dataset.format ?? null`
    ),
    type: await typeValue(),
  };
  await closeDialog();
  check(
    'the settings the page keeps come back after a reload: Mermaid, written as a state diagram',
    kept?.exporter === 'mermaid' &&
      kept.inputs.mermaid?.type === 'state' &&
      reopened.format === 'mermaid' &&
      reopened.type === 'state',
    `${JSON.stringify(kept)}; ${JSON.stringify(reopened)}`
  );
  check(
    'the settings are never written into the document',
    keptDoc === docBefore,
    keptDoc.slice(0, 120)
  );
  await page.load('');
  await openDialog();
  await made();
  const fresh = await evaluate<string | null>(
    `document.querySelector('${DIALOG} [data-format][data-state=checked]')?.dataset.format ?? null`
  );
  await closeDialog();
  check(
    'without the page keeping them, a new editor starts at the first format',
    fresh === 'json',
    String(fresh)
  );

  // The page's own panel on useExport.
  console.log('\n-- an export panel of the host own');
  await page.load('?ownexport&refuse=mermaid');
  await click(
    await centreOf('[data-editor-region=toolbar] [data-action=export]')
  );
  await need(`!!document.querySelector(${js(OWN)})`, 3000);
  const listed = await evaluate<
    { id: string; grade: string; options: string; inputs: string }[]
  >(
    `[...document.querySelectorAll('${OWN} [data-own-format]')].map(i => ({ id: i.dataset.ownFormat, grade: i.dataset.grade, options: i.dataset.options, inputs: i.dataset.inputs }))`
  );
  check(
    "the bar's Export opens the page's own panel, which lists the exporters in force as data",
    !(await page.exists(DIALOG)) &&
      JSON.stringify(listed.map(e => e.id)) ===
        JSON.stringify(['json', 'mermaid', 'drawio', 'svg', 'png', 'pdf']) &&
      listed.find(e => e.id === 'mermaid')?.grade === 'nearest' &&
      listed.find(e => e.id === 'mermaid')?.inputs === 'type' &&
      listed.find(e => e.id === 'png')?.options === 'background colors scale',
    JSON.stringify(listed)
  );
  const makeOwn = async (id: string): Promise<string> => {
    await click(await centreOf(`${OWN} [data-own-format=${id}]`));
    await click(await centreOf(`${OWN} [data-action=own-make]`));
    await need(
      `document.querySelector('${OWN} [data-slot=own-status]').dataset.status !== ''`,
      30_000
    );
    return evaluate<string>(
      `document.querySelector('${OWN} [data-slot=own-status]').dataset.status`
    );
  };
  const refused = await makeOwn('mermaid');
  const ownDoc = JSON.parse(
    await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)
  ) as DiagramDoc;
  const json = await makeOwn('json');
  const jsonText = await evaluate<string>(
    `document.querySelector('${OWN} [data-slot=own-text]').textContent`
  );
  const beforeSave = (await told()).length;
  await click(await centreOf(`${OWN} [data-action=own-save]`));
  const afterSave = await told();
  await shoot('own-export');
  check(
    "the page's panel makes files through onExport: Mermaid refused, JSON made as the document, and Save tells onExported",
    refused === 'refused' &&
      json === 'made' &&
      jsonText === `${JSON.stringify(ownDoc, null, 2)}\n` &&
      beforeSave === 0 &&
      afterSave.length === 1 &&
      afterSave[0]?.exporter === 'json' &&
      afterSave[0]?.text === jsonText,
    `${refused}, ${json}, ${beforeSave}, ${afterSave.length}`
  );
  const picture = await makeOwn('png');
  check(
    "the page's panel makes a PNG through the same function",
    picture === 'made',
    picture
  );
  await click(await centreOf(`${OWN} [data-action=own-close]`));

  await page.load('?refuse=mermaid');
  await openDialog();
  await chooseFormat('mermaid');
  const failed = await evaluate<string>(
    `document.querySelector('${DIALOG} [data-slot=export-body]')?.textContent ?? ''`
  );
  const downloadOff = await evaluate<boolean>(
    `document.querySelector('${DIALOG} [data-action=export-download]').disabled`
  );
  await closeDialog();
  check(
    "the editor's own dialog refuses the same format, by the same function",
    failed.includes(EDITOR_LABELS.exportRefused) && downloadOff,
    failed.slice(0, 160)
  );

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
