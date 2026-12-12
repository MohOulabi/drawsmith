// The third part of the site's check, run after `check-examples.ts` by
// `site check` with a time limit of its own. Every live example on a docs
// page is measured in the docs column, at a laptop's width and at a wider
// one, where the ready-made editor has room for its side columns. Each
// must draw at a size that reads: its drawing has a size, at least one
// node is drawn, nothing spills out of its frame or is cut off inside an
// editor, the drawing is not shown smaller than `FLOOR` unless the
// example is listed in `SMALLER`, the wheel over it scrolls the page, and
// the page logs no error. Then the docs' frame is held still: nothing in
// the bar, the sidebar or the table of contents changes size when a tab
// is pointed at or focused, when another heading comes into view, or when
// the mode changes, and the section tabs stand in the same place
// whichever is chosen. Run after a build:
//   bun scripts/check-example-sizes.ts [--pictures <dir>]   (from site/)

import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { type Driver, missing, openBrowser } from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { argument } from '@drawsmith/checks/command-line';
import { serveSite } from './serve.ts';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');

/** The windows the docs are measured in: a laptop's, whose docs column
 *  is about 700 pixels wide, and a wider one, whose column of about 870
 *  gives the ready-made editor room for its side columns. */
const WINDOWS = [1280, 1440];

/** The smallest a drawing may be shown, as a share of its own size. */
const FLOOR = 0.6;

/** Examples allowed a smaller drawing, with the share each may go down
 *  to and why. */
const SMALLER: Record<string, { floor: number; why: string }> = {
  'large-diagram': {
    floor: 0,
    why: 'it is about drawing 2,000 nodes, fitted whole',
  },
  'large-service-map': {
    floor: 0,
    why: 'it is about drawing 2,000 nodes, fitted whole',
  },
  // The order flow is six steps across. In a laptop's docs column it is
  // drawn at a little over half its size, and wider than that elsewhere.
  ...Object.fromEntries(
    [
      'workflow-builder',
      'workflow-run',
      'workflow-steps',
      'workflow-connections',
      'workflow-live',
      'workflow-save',
    ].map(name => [
      name,
      { floor: 0.5, why: 'the order flow is four steps across' },
    ])
  ),
  // The same wide rows on an editing canvas, which keeps a margin round
  // the drawing: a little under half size in a laptop's docs column.
  'type-journey-edit': {
    floor: 0.45,
    why: 'a journey is one wide row of stages, here on an editing canvas',
  },
  'type-kanban-edit': {
    floor: 0.45,
    why: 'a board is four columns across, here on an editing canvas',
  },
  // In a laptop's docs column an editing canvas is about 640 pixels
  // across, where these rows are fitted whole a little under 60%: 59% for
  // the timeline and 56% for the roadmap, measured on 12 December 2026.
  'type-timeline-edit': {
    floor: 0.55,
    why: 'a timeline puts its periods side by side in one row, here on an editing canvas',
  },
  'kind-first': {
    floor: 0.55,
    why: 'a roadmap is one row of stages as long as their weeks, here on an editing canvas',
  },
  'type-journey': {
    floor: 0.5,
    why: 'a user journey lays its six steps out in one row',
  },
  'read-on-a-phone': {
    floor: 0,
    why: 'it shows a wide flow fitted whole in a phone-wide frame, beside the same flow opened at a readable size',
  },
  'type-kanban': {
    floor: 0.5,
    why: 'a board shows its four columns side by side',
  },
};

/** Examples that show no drawing when they first load, and why. */
const NO_DRAWING: Record<string, string> = {
  'diagram-states':
    'it starts on a Mermaid type that is not drawn, to show the words a host gives that state',
  'draw-model-output':
    'it draws when the reader presses Ask, since the page is about a reply that arrives',
  'open-and-save':
    'it draws once the reader opens a file or a sample, since the page is about opening files',
  'png-on-your-server':
    'it shows the PNG files its route drew when the site was built, which are pictures and not a drawing',
  'editor-model-answer':
    'its editor starts empty and the answer is written in when the reader presses Ask, since the page is about a reply that arrives',
  'limits-svg':
    'it shows the flat SVG its functions made when the site was built, which has no drawing of its own',
  'limits-png':
    'it shows the PNG its functions drew when the site was built, which is a picture and not a drawing',
  'fallback-font':
    'it shows the two PNG files its functions drew when the site was built, which are pictures and not a drawing',
  'limits-pdf':
    'it shows what its PDF functions gave when the site was built, as words',
  'limits-text':
    'it shows the text its functions wrote when the site was built, as words',
};

const checks = createChecks('chrome', {});
const { check } = checks;

/** The address of every built docs page whose HTML holds a live
 *  example. */
function docsPagesWithExamples(): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (
        name.endsWith('.html') &&
        /class="example"/.test(readFileSync(path, 'utf8'))
      )
        found.push(
          `/${relative(OUT, path)}`
            .replace(/\.html$/, '')
            .replace(/\/index$/, '')
        );
    }
  };
  walk(join(OUT, 'docs'));
  return found.sort();
}

/** What is measured of one example, in the page. */
interface Measured {
  name: string;
  /** The width and height of each drawing and canvas in the example. */
  boxes: [number, number][];
  nodes: number;
  /** The smallest scale a node is drawn at, from its own units to the
   *  page's pixels, or null with no node. */
  scale: number | null;
  /** What spills out of the frame or is cut off, as short descriptions. */
  spills: string[];
}

/** Measures every live example on the page, read in the page. */
const MEASURE = `(() => {
  const describe = el => el.tagName.toLowerCase() +
    (el.getAttribute('data-slot') ? '[' + el.getAttribute('data-slot') + ']' : '') +
    (el.getAttribute('data-editor-region') ? '[' + el.getAttribute('data-editor-region') + ']' : '');
  const clips = v => v === 'auto' || v === 'scroll' || v === 'hidden' || v === 'clip';
  return [...document.querySelectorAll('section.example[data-example]')]
    .map(section => {
      const result = section.querySelector('.example-result');
      if (!result) return null;
      const frame = result.getBoundingClientRect();
      const drawings = [...result.querySelectorAll('svg, .drawsmith-canvas')]
        .filter(el => el.matches('.drawsmith-canvas') || el.querySelector('[data-drawsmith-kind]'));
      const nodes = [...result.querySelectorAll('[data-drawsmith-kind="node"]')]
        .filter(n => n instanceof SVGGraphicsElement)
        .filter(n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const scales = nodes.map(n => { const m = n.getScreenCTM(); return m ? Math.hypot(m.a, m.b) : null; })
        .filter(s => s !== null);
      const spills = [];
      if (result.scrollWidth > result.clientWidth + 1)
        spills.push('the frame scrolls sideways by ' + (result.scrollWidth - result.clientWidth) + ' px');
      for (const el of result.querySelectorAll('*')) {
        if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
        if (el.closest('pre')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.left < frame.left - 1 || r.right > frame.right + 1)
          spills.push(describe(el) + ' reaches past the frame');
        // Inside an editor, a part that hides what it holds: the canvas
        // is a view onto a larger drawing, and the lists scroll their rows.
        if (el.closest('[data-slot="editor-frame"]') &&
            !el.closest('[data-editor-region="canvas"], [data-editor-region="lists"], [data-editor-region="panels"]')) {
          // Text kept for screen readers alone is clipped on purpose.
          if (r.width <= 2 || r.height <= 2) continue;
          const box = el.closest('[data-slot="editor-frame"]').getBoundingClientRect();
          if (r.bottom > box.bottom + 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.left < box.left - 1)
            spills.push(describe(el) + ' reaches past the editor');
          const style = getComputedStyle(el);
          if (clips(style.overflowX) && el.scrollWidth > el.clientWidth + 1)
            spills.push(describe(el) + ' cuts off ' + (el.scrollWidth - el.clientWidth) + ' px at its end');
          if (clips(style.overflowY) && el.scrollHeight > el.clientHeight + 1)
            spills.push(describe(el) + ' cuts off ' + (el.scrollHeight - el.clientHeight) + ' px at its foot');
        }
      }
      return {
        name: section.dataset.example,
        boxes: drawings.map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }),
        nodes: nodes.length,
        scale: scales.length ? Math.min(...scales) : null,
        spills: [...new Set(spills)].slice(0, 4),
      };
    })
    .filter(Boolean);
})()`;

/** Opens a page, loads its examples that wait to be asked, and waits for
 *  every drawing to settle. */
async function open(browser: Driver, origin: string, path: string) {
  await browser.goto(`${origin}${path}`);
  const settled = async (expression: string) => {
    const start = Date.now();
    while (Date.now() - start < 15_000) {
      if (await browser.evaluate<boolean>(expression)) return true;
      await Bun.sleep(100);
    }
    return false;
  };
  await settled("document.readyState === 'complete'");
  await browser.evaluate(
    "([...document.querySelectorAll('[data-load-example]')].forEach(b => b.click()), true)"
  );
  await settled(
    "[...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
  );
  // A canvas fits its drawing once it has measured its box.
  await Bun.sleep(900);
}

/** The size of every element of the docs' frame (the bar, the section
 *  tabs, the sidebar and the table of contents), in page order, read in
 *  the page. The mode button's two icons are left out: one shows at a
 *  time, both the same size. */
const FRAME_SIZES = `[...document.querySelectorAll('.masthead, .masthead *, .side-nav, .side-nav *, .toc, .toc *')].filter(el => !el.closest('.mode-icon'))
  .map(el => { const r = el.getBoundingClientRect(); return Math.round(r.width * 10) / 10 + 'x' + Math.round(r.height * 10) / 10; })`;

/** The elements whose size changed between two readings, by place. */
function changed(a: string[], b: string[]): string[] {
  const out: string[] = [];
  if (a.length !== b.length) out.push(`${a.length} elements, then ${b.length}`);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) out.push(`element ${i}: ${a[i]} then ${b[i]}`);
  return out;
}

/** The docs' frame holds still: tabs pointed at and focused, the heading
 *  in view changing, the mode changing, and each tab chosen in turn. */
async function checkFrame(browser: Driver, origin: string): Promise<void> {
  for (const width of WINDOWS) {
    await browser.setScreen({ width, height: 900, scale: 1, mobile: false });
    const page = '/docs/guides/diagram';
    await open(browser, origin, page);
    const base = await browser.evaluate<string[]>(FRAME_SIZES);
    const moved: string[] = [];
    const tabs = await browser.evaluate<{ x: number; y: number }[]>(
      "[...document.querySelectorAll('.area-switch a')].map(a => { const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })"
    );
    for (const [i, at] of tabs.entries()) {
      await browser.mouse('move', at);
      await browser.evaluate(
        `(document.querySelectorAll('.area-switch a')[${i}].focus(), true)`
      );
      await Bun.sleep(200);
      moved.push(
        ...changed(base, await browser.evaluate<string[]>(FRAME_SIZES)).map(
          c => `tab ${i} pointed at and focused: ${c}`
        )
      );
    }
    await browser.mouse('move', { x: 2, y: 400 });
    const headings = await browser.evaluate<number>(
      "document.querySelectorAll('.toc a').length"
    );
    for (let i = 0; i < headings; i++) {
      await browser.evaluate(
        `(document.getElementById(decodeURIComponent(document.querySelectorAll('.toc a')[${i}].getAttribute('href').slice(1)))?.scrollIntoView(), true)`
      );
      await Bun.sleep(250);
      moved.push(
        ...changed(base, await browser.evaluate<string[]>(FRAME_SIZES)).map(
          c => `heading ${i} in view: ${c}`
        )
      );
    }
    await browser.evaluate('(scrollTo(0, 0), true)');
    for (const step of ['the mode changed', 'the mode changed back']) {
      await browser.evaluate(
        "(document.querySelector('.masthead .icon-button:not(.menu-button):not(.search-button)').click(), true)"
      );
      await Bun.sleep(300);
      moved.push(
        ...changed(base, await browser.evaluate<string[]>(FRAME_SIZES)).map(
          c => `${step}: ${c}`
        )
      );
    }
    check(
      `nothing in the docs' frame changes size in a ${width} px window when a tab is pointed at or focused, another heading comes into view, or the mode changes`,
      moved.length === 0,
      moved.slice(0, 6).join('\n     ')
    );
    const rows: string[] = [];
    const hrefs = await browser.evaluate<string[]>(
      "[...document.querySelectorAll('.area-switch a')].map(a => a.getAttribute('href'))"
    );
    // The Examples tab leads out of the docs to the gallery, which has a
    // frame of its own: the row is held on every page it shows on.
    check(
      `the docs have four section tabs, Learn, Guides, Reference and Examples, the last leading to the gallery, in a ${width} px window`,
      hrefs.length === 4 && hrefs[3] === '/examples',
      hrefs.join(', ')
    );
    for (const href of hrefs.filter(h => h.startsWith('/docs'))) {
      await open(browser, origin, href);
      rows.push(
        await browser.evaluate<string>(
          "[...document.querySelectorAll('.area-switch a')].map(a => { const r = a.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (a.hasAttribute('aria-current') ? '*' : ''); }).join('  ')"
        )
      );
    }
    const places = rows.map(row => row.replaceAll('*', ''));
    const chosen = rows.map(
      row => row.split('  ').filter(t => t.endsWith('*')).length
    );
    check(
      `the section tabs stand in the same place in a ${width} px window whichever is chosen, and one is chosen at a time`,
      places.every(p => p === places[0]) && chosen.every(n => n === 1),
      rows.join('\n     ')
    );
  }
}

async function main(): Promise<void> {
  const absent = await missing('chrome');
  if (absent) {
    console.log(`${absent}: the checks in the browser SKIPPED`);
    return;
  }
  const pictures = argument('pictures');
  if (pictures) mkdirSync(pictures, { recursive: true });
  const server = serveSite(OUT);
  const browser = await openBrowser('chrome', { width: 1440, height: 900 });
  const stopWatchdog = startWatchdog('site example sizes check', async () => {
    await browser.close();
    server.stop();
  });
  try {
    const pages = docsPagesWithExamples();
    for (const width of WINDOWS) {
      await browser.setScreen({ width, height: 900, scale: 1, mobile: false });
      const problems = {
        empty: [] as string[],
        nodes: [] as string[],
        spills: [] as string[],
        small: [] as string[],
        errors: [] as string[],
        trapped: [] as string[],
      };
      const smallest = new Map<string, number>();
      let count = 0;
      for (const path of pages) {
        browser.errors.length = 0;
        await open(browser, server.origin, path);
        const found = await browser.evaluate<Measured[]>(MEASURE);
        for (const m of found) {
          count++;
          const at = `${m.name} on ${path}`;
          const drawn = NO_DRAWING[m.name] === undefined;
          if (
            drawn &&
            (m.boxes.length === 0 || m.boxes.some(([w, h]) => w < 1 || h < 1))
          )
            problems.empty.push(`${at}: ${JSON.stringify(m.boxes)}`);
          if (drawn && m.nodes === 0) problems.nodes.push(at);
          if (m.spills.length)
            problems.spills.push(`${at}: ${m.spills.join(', ')}`);
          const floor = SMALLER[m.name]?.floor ?? FLOOR;
          if (m.scale !== null) {
            smallest.set(m.name, Math.min(smallest.get(m.name) ?? 9, m.scale));
            if (m.scale < floor - 0.005)
              problems.small.push(`${at}: ${Math.round(m.scale * 100)}%`);
          }
          if (pictures) {
            const box = await browser.evaluate<{
              x: number;
              y: number;
              w: number;
              h: number;
            } | null>(
              `(() => { const el = document.querySelector('section.example[data-example="${m.name}"] .example-result'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: Math.min(r.height, 900) }; })()`
            );
            await Bun.sleep(150);
            if (box)
              await Bun.write(
                join(pictures, `${width}-${m.name}.png`),
                await browser.screenshot(
                  { x: box.x, y: box.y, width: box.w, height: box.h },
                  1
                )
              );
          }
        }
        // The wheel over each drawing scrolls the page, which is the
        // reader's until they press the drawing.
        for (const m of found) {
          const at = await browser.evaluate<{
            x: number;
            y: number;
            down: boolean;
          } | null>(
            `(() => { const r = document.querySelector('section.example[data-example="${m.name}"] .example-result'); if (!r) return null; const d = r.querySelector('.drawsmith-canvas') || r.querySelector('svg.drawsmith-diagram') || r.querySelector('svg') || r; d.scrollIntoView({ block: 'center' }); const b = d.getBoundingClientRect(); const down = scrollY + innerHeight < document.documentElement.scrollHeight - 320; return { x: b.left + b.width / 2, y: Math.max(b.top, 0) + Math.min(b.height, innerHeight) / 2, down }; })()`
          );
          if (!at) continue;
          await Bun.sleep(150);
          const before = await browser.evaluate<number>('scrollY');
          await browser.mouse('move', at);
          await browser.wheel(at, 0, at.down ? 300 : -300);
          await Bun.sleep(350);
          const after = await browser.evaluate<number>('scrollY');
          if (Math.abs(after - before) < 100)
            problems.trapped.push(
              `${m.name} on ${path}: the page moved ${Math.round(after - before)} px for 300 px of wheel`
            );
        }
        if (browser.errors.length)
          problems.errors.push(
            `${path}: ${browser.errors.slice(0, 2).join(' | ')}`
          );
      }
      const in_ = `in a ${width} px window`;
      const show = (list: string[]) => list.slice(0, 6).join('\n     ');
      check(
        `every live example ${in_} (${count} on ${pages.length} pages) draws at a size, past what NO_DRAWING excuses`,
        problems.empty.length === 0,
        show(problems.empty)
      );
      check(
        `every live example ${in_} draws at least one node, past what NO_DRAWING excuses`,
        problems.nodes.length === 0,
        show(problems.nodes)
      );
      check(
        `nothing in a live example ${in_} reaches past its frame or is cut off inside an editor`,
        problems.spills.length === 0,
        show(problems.spills)
      );
      check(
        `no live example ${in_} shows its drawing under ${FLOOR * 100}% of its size, past those SMALLER lists`,
        problems.small.length === 0,
        show(problems.small)
      );
      check(
        `the wheel over every live example ${in_} scrolls the page`,
        problems.trapped.length === 0,
        show(problems.trapped)
      );
      check(
        `the pages with live examples log no error ${in_}`,
        problems.errors.length === 0,
        show(problems.errors)
      );
      const low = [...smallest].sort((a, b) => a[1] - b[1]).slice(0, 5);
      console.log(
        `     smallest ${in_}: ${low.map(([n, s]) => `${n} ${Math.round(s * 100)}%`).join(', ')}`
      );
    }
    await checkFrame(browser, server.origin);
  } finally {
    stopWatchdog();
    await browser.close();
    server.stop();
  }
}

try {
  await main();
} catch (error) {
  checks.fail();
  console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`);
}
console.log(checks.summary());
process.exit(checks.failures() > 0 ? 1 : 0);
