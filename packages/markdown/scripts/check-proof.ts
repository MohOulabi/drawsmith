// Builds the proof page and opens it in a headless Chrome, holding that:
// the diagrams are drawn, with the bundled font; switching the page to
// dark changes their colours with no script inside any diagram; the page
// asks for nothing beyond its own folder; and axe finds nothing, light or
// dark. Skips, and says so, when no Chrome is found.
//
//   bun scripts/check-proof.ts
//
// Needs `bun run build` first, for the stylesheets and fonts of
// @drawsmith/core.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Cdp, findChrome } from './chrome';
import { buildProof } from './proof';

const chromePath = findChrome();
if (!chromePath) {
  console.log(
    'Skipped: no Chrome found (set CHROME_PATH to run the browser check).'
  );
  process.exit(0);
}

const { page, events } = await buildProof();
const drawn = events.filter(e => e.status === 'ok').length;
console.log(`Built ${page}: ${drawn} of ${events.length} diagrams drawn`);

const profile = mkdtempSync(join(tmpdir(), 'drawsmith-markdown-chrome-'));
const chrome = Bun.spawn(
  [
    chromePath,
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--window-size=1000,900',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' }
);

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`
  );
}

async function devtoolsPort(): Promise<number> {
  const file = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const port = Number(readFileSync(file, 'utf8').split('\n')[0]);
      if (port > 0) return port;
    }
    await Bun.sleep(100);
  }
  throw new Error('Chrome did not open its DevTools port');
}

/** What the page says about one diagram's drawing, read in the page. */
interface Look {
  width: number;
  height: number;
  texts: number;
  background: string;
  nodeFill: string;
  textFill: string;
}

try {
  const port = await devtoolsPort();
  const targets = (await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const target = targets.find(t => t.type === 'page');
  if (!target) throw new Error('no page target');
  const cdp = await Cdp.open(target.webSocketDebuggerUrl);

  const requests: string[] = [];
  cdp.on('Network.requestWillBeSent', p => {
    requests.push((p.request as { url: string }).url);
  });
  const errors: string[] = [];
  cdp.on('Runtime.exceptionThrown', p => {
    errors.push(JSON.stringify(p.exceptionDetails));
  });
  await cdp.send('Network.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  async function evaluate<T>(expression: string): Promise<T> {
    const r = (await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }

  const loaded = new Promise<void>(done =>
    cdp.on('Page.loadEventFired', () => done())
  );
  await cdp.send('Page.navigate', { url: pathToFileURL(page).href });
  await loaded;
  await evaluate('document.fonts.ready.then(() => true)');

  const look = (): Promise<Look[]> =>
    evaluate<
      Look[]
    >(`[...document.querySelectorAll('figure.drawsmith svg')].map(svg => {
      const box = svg.getBoundingClientRect();
      const fill = el => el ? getComputedStyle(el).fill : '';
      return {
        width: box.width,
        height: box.height,
        texts: svg.querySelectorAll('text').length,
        background: fill(svg.querySelector('[data-drawsmith-part=background] path')),
        nodeFill: fill(svg.querySelector('[data-drawsmith-part=node] path')),
        textFill: fill(svg.querySelector('[data-drawsmith-part=node] text')),
      };
    })`);

  const light = await look();
  check(
    'every diagram that can be drawn is an inline SVG in a figure',
    light.length === drawn && drawn === 3,
    `${light.length} SVGs`
  );
  check(
    'each is drawn at a size, with its labels',
    light.every(l => l.width > 100 && l.height > 50 && l.texts > 0),
    light.map(l => `${Math.round(l.width)}x${Math.round(l.height)}`).join(', ')
  );
  check(
    'each fits the column',
    await evaluate<boolean>(
      `[...document.querySelectorAll('figure.drawsmith svg')].every(s => s.getBoundingClientRect().right <= document.querySelector('main').getBoundingClientRect().right + 0.5)`
    )
  );
  check(
    'labels are set in the bundled font',
    await evaluate<boolean>(
      `document.fonts.check('500 15px Fustat') && [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Fustat' && f.status === 'loaded')`
    )
  );
  check(
    'no diagram holds a script or an event handler',
    await evaluate<boolean>(
      `[...document.querySelectorAll('figure.drawsmith')].every(f => !f.querySelector('script, foreignObject') && ![...f.querySelectorAll('*')].some(el => [...el.attributes].some(a => a.name.startsWith('on') || a.name === 'href' || a.name === 'src')))`
    )
  );
  check(
    'the unsupported block keeps its code under a note',
    await evaluate<boolean>(
      `(() => { const note = document.querySelector('.drawsmith-note'); const pre = note && note.nextElementSibling; return !!note && note.textContent.includes('gantt') && pre?.tagName === 'PRE' && pre.textContent.startsWith('gantt'); })()`
    )
  );
  check(
    'the block marked nodraw stays as code',
    await evaluate<boolean>(
      `[...document.querySelectorAll('pre code.language-mermaid')].some(c => c.textContent.startsWith('flowchart TD'))`
    )
  );

  const AXE = readFileSync(
    createRequire(join(import.meta.dir, '..', 'package.json')).resolve(
      'axe-core/axe.min.js'
    ),
    'utf8'
  );
  async function axe(mode: string): Promise<void> {
    const found = await evaluate<
      { id: string; nodes: number; help: string; targets: string }[]
    >(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ') })))"
    );
    check(
      `axe finds nothing, ${mode}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }
  // axe is the check's own script, added after the page's requests were
  // counted below and run in the page's world only to read it.
  const before = [...requests];
  await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
  await axe('light');

  // The site's switch sets the class theme.css reads; no diagram has a
  // script, so whatever changes is the stylesheet's doing.
  await evaluate(`document.getElementById('mode').click()`);
  const dark = await look();
  check(
    'switching the page to dark changes every diagram',
    dark.length === light.length &&
      dark.every(
        (d, i) =>
          d.background !== light[i]?.background &&
          d.nodeFill !== light[i]?.nodeFill &&
          d.textFill !== light[i]?.textFill
      ),
    `background ${light[0]?.background} -> ${dark[0]?.background}`
  );
  await axe('dark');

  const shots = join(page, '..');
  for (const [mode, click] of [
    ['dark', false],
    ['light', true],
  ] as const) {
    if (click) await evaluate(`document.getElementById('mode').click()`);
    const { data } = (await cdp.send('Page.captureScreenshot', {
      captureBeyondViewport: true,
      format: 'png',
    })) as { data: string };
    await Bun.write(join(shots, `${mode}.png`), Buffer.from(data, 'base64'));
  }

  const outside = before.filter(
    url => !url.startsWith('file://') && !url.startsWith('data:')
  );
  check(
    'the page asks for nothing beyond its own folder',
    outside.length === 0 && before.length > 0,
    outside.join(', ') || `${before.length} local requests`
  );
  check('no error in the page', errors.length === 0, errors.join('; '));
  cdp.close();
} catch (error) {
  failures++;
  console.log(`FAIL ${error instanceof Error ? error.message : error}`);
} finally {
  chrome.kill();
  await chrome.exited;
  rmSync(profile, { recursive: true, force: true });
}

console.log(
  failures === 0
    ? `\nAll checks passed. Open ${page}`
    : `\n${failures} check(s) failed.`
);
process.exit(failures === 0 ? 0 : 1);
