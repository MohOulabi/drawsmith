// Accuracy against what Chrome draws, with the merged fonts loaded and
// 'calt' and 'liga' off (as the renderer emits), and the line breaks that
// differ from breaks made with Chrome's own SVG widths.
//
//   bun scripts/text/accuracy.ts
//
// 1. Widths: every distinct corpus line, at 11, 12.5, 13, 14 and 15 px, in
//    all five faces: table width against SVG getComputedTextLength, as max,
//    p99 and mean error for Latin, Arabic and mixed lines (covered text).
// 2. Wraps: the text spike's comparison (sizes 12.5, 14, 15; weights 500,
//    600; widths 48 to 280): the same greedy wrapper once with table widths
//    and once with Chrome's SVG widths. Every wrap that differs is explained:
//    at each decision where the two disagree (a candidate line fits by one
//    width and not by the other), the SVG width is compared with HarfBuzz's
//    exact width of the same text. "snap" means Chrome returned HarfBuzz's
//    width rounded to 1/64 px and the limit falls between the two; anything
//    else is a real measurement difference.
// 3. The 45 wraps the spike listed (spikes/text/results-corpus), re-run and
//    explained the same way.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the
// script skips and says so.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findChrome, openChrome } from './lib/chrome.ts';
import { FACE_FILES, FONTS_DIR } from './lib/fonts.ts';
import { createShaper, loadHbFont, scriptRuns } from './lib/hb.ts';
import { loadLabels } from './lib/labels.ts';

const fmt = (r?: number[]) =>
  r ? `${(r[0] ?? 0).toFixed(5)} to ${(r[1] ?? 0).toFixed(5)} px` : '-';

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): accuracy check SKIPPED');
  process.exit(0);
}

const SIZES = [11, 12.5, 13, 14, 15];
const WRAP_SIZES = [12.5, 14, 15];
const WRAP_WEIGHTS = [500, 600];
const MAX_WIDTHS = [48, 80, 120, 160, 200, 280];

const labels = loadLabels();
const lines = [...new Set(labels.flatMap(l => l.split(/\r?\n/)))].filter(
  Boolean
);

const built = await Bun.build({
  entrypoints: [join(import.meta.dir, 'lib', 'page-core.ts')],
  format: 'esm',
  target: 'browser',
});
if (!built.success) throw new Error(built.logs.join('\n'));
const code = (await built.outputs[0]?.text()) ?? '';

// HarfBuzz, unrounded, for explaining decisions
const hbFonts = new Map(
  FACE_FILES.map(([file, weight, italic]) => {
    const f = loadHbFont(join(FONTS_DIR, file));
    return [`${weight}/${italic}`, { f, shaper: createShaper(f) }] as const;
  })
);
function hbPx(text: string, size: number, weight: number): number {
  const h = hbFonts.get(`${weight}/false`);
  if (!h) throw new Error(`no face ${weight}`);
  let units = 0;
  for (const run of scriptRuns(text))
    units += h.shaper.units(run.cps, run.script);
  return (units * size) / h.f.upem;
}

interface Decision {
  text: string;
  table: number;
  svg: number;
}
interface WrapDiff {
  cfg: string;
  label: string;
  maxW: number;
  table: string[];
  svg: string[];
  covered: boolean;
  decisions: Decision[];
}

const session = await openChrome(chromePath);
try {
  const out = await session.page.evaluate(
    async (src, lines, labels, args) => {
      const url = URL.createObjectURL(
        new Blob([src], { type: 'text/javascript' })
      );
      const S = await import(url);
      const m = S.createTableMeasurer(S.DEFAULT_FACES);
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '8000');
      svg.setAttribute('height', '100');
      document.body.appendChild(svg);
      const css = (size: number, weight: number, italic: boolean) =>
        `font-family:'Inter Arabic';font-size:${size}px;font-weight:${weight};` +
        `font-style:${italic ? 'italic' : 'normal'};white-space:pre;` +
        `font-feature-settings:'calt' 0,'liga' 0;`;

      // 1. widths
      const covered = lines.map((l: string) => m.covers(l, { size: 14 }));
      const widths: Record<string, { table: number[]; svg: number[] }> = {};
      for (const size of args.sizes)
        for (const [weight, italic] of args.styles) {
          svg.textContent = '';
          const els = lines.map((t: string) => {
            const el = document.createElementNS(NS, 'text');
            el.setAttribute('y', '50');
            el.setAttribute('style', css(size, weight, italic));
            el.textContent = t;
            svg.appendChild(el);
            return el as SVGTextElement;
          });
          widths[`${size}/${weight}${italic ? 'i' : ''}`] = {
            svg: els.map((e: SVGTextElement) => e.getComputedTextLength()),
            table: lines.map((l: string) =>
              m.measure(l, { size, weight, italic })
            ),
          };
        }

      // 2. wraps
      svg.textContent = '';
      const probe = document.createElementNS(NS, 'text') as SVGTextElement;
      svg.appendChild(probe);
      const diffs: unknown[] = [];
      let compared = 0;
      const wrapOne = (
        label: string,
        maxW: number,
        size: number,
        weight: number
      ) => {
        probe.setAttribute('style', css(size, weight, false));
        const style = { size, weight };
        const seen = new Set<string>();
        const tw = (s: string) => {
          seen.add(s);
          return m.measure(s, style);
        };
        const sw = (s: string) => {
          seen.add(s);
          probe.textContent = s;
          return probe.getComputedTextLength();
        };
        const table: string[] = S.wrapLines(label, maxW, tw);
        const svgLines: string[] = S.wrapLines(label, maxW, sw);
        if (table.join('\n') === svgLines.join('\n')) return null;
        const max = S.roundPx(maxW);
        const decisions = [...seen]
          .map(text => ({ text, table: tw(text), svg: sw(text) }))
          .filter(d => S.roundPx(d.table) <= max !== S.roundPx(d.svg) <= max);
        return {
          label,
          maxW,
          table,
          svg: svgLines,
          covered: label.split('\n').every(l => m.covers(l, style)),
          decisions,
        };
      };
      for (const size of args.wrapSizes)
        for (const weight of args.wrapWeights)
          for (const label of labels)
            for (const maxW of args.maxWidths) {
              compared++;
              const d = wrapOne(label, maxW, size, weight);
              if (d) diffs.push({ cfg: `${size}/${weight}`, ...d });
            }
      const spike = args.spike.map(
        (e: { cfg: string; label: string; maxW: number }) => {
          const [size, weight] = e.cfg.split('/').map(Number);
          const d = wrapOne(e.label, e.maxW, size ?? 0, weight ?? 0);
          return {
            cfg: e.cfg,
            label: e.label,
            maxW: e.maxW,
            same: !d,
            ...(d ?? {}),
          };
        }
      );
      return { covered, widths, diffs, compared, spike };
    },
    code,
    lines,
    labels,
    {
      sizes: SIZES,
      styles: FACE_FILES.map(([, w, i]): [number, boolean] => [w, i]),
      wrapSizes: WRAP_SIZES,
      wrapWeights: WRAP_WEIGHTS,
      maxWidths: MAX_WIDTHS,
      spike: spikeExamples(),
    }
  );
  console.log(`Chrome ${session.version}, ${lines.length} distinct lines`);
  report(out as unknown as Result);
} finally {
  await session.browser.close();
}

interface Result {
  covered: boolean[];
  widths: Record<string, { table: number[]; svg: number[] }>;
  diffs: WrapDiff[];
  compared: number;
  spike: (WrapDiff & { same: boolean })[];
}

function spikeExamples(): { cfg: string; label: string; maxW: number }[] {
  const file = join(
    import.meta.dir,
    '..',
    '..',
    '..',
    '..',
    'spikes',
    'text',
    'results-corpus',
    'line-break-split.json'
  );
  if (!existsSync(file)) return [];
  const j = JSON.parse(readFileSync(file, 'utf8'));
  return j.coveredExamples.filter(
    (e: { table: string[]; svgPlain: string[] }) =>
      e.table.join('\n') !== e.svgPlain.join('\n')
  );
}

function stats(errs: number[]) {
  const a = errs.map(Math.abs).sort((x, y) => x - y);
  const q = (p: number) =>
    a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
  const mean = a.reduce((s, x) => s + x, 0) / (a.length || 1);
  return `n ${a.length}, max ${(a[a.length - 1] ?? 0).toFixed(3)} px, p99 ${q(0.99).toFixed(3)} px, mean ${mean.toFixed(4)} px`;
}

function category(line: string): string {
  const ar = /\p{Script=Arabic}/u.test(line);
  const la = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u.test(
    line
  );
  return ar && la ? 'mixed' : ar ? 'arabic' : 'latin';
}

function explain(d: Decision, cfg: string) {
  const [size, weight] = cfg.split('/').map(Number);
  const exact = hbPx(d.text, size ?? 0, weight ?? 0);
  const snapped =
    Math.abs(d.svg - exact) < 1 / 64 && Number.isInteger(d.svg * 64);
  return { ...d, exact: +exact.toFixed(5), kind: snapped ? 'snap' : 'real' };
}

function classify(diffs: WrapDiff[]) {
  const kinds: Record<string, number> = {};
  const examples: Record<string, unknown[]> = {};
  const ranges: Record<string, { exact: number[]; svg: number[] }> = {};
  for (const d of diffs) {
    const ex = d.decisions.map(x => explain(x, d.cfg));
    const kind = !ex.length
      ? 'no decision found'
      : ex.every(x => x.kind === 'snap')
        ? ex.some(x => Math.round(x.table * 100) / 100 === d.maxW)
          ? 'snap, exact tie (table width equals the limit)'
          : 'snap, limit between exact and snapped width'
        : 'real';
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    for (const x of ex) {
      const r = ranges[kind] ?? {
        exact: [Infinity, -Infinity],
        svg: [Infinity, -Infinity],
      };
      ranges[kind] = r;
      r.exact = [
        Math.min(r.exact[0], x.exact - d.maxW),
        Math.max(r.exact[1], x.exact - d.maxW),
      ];
      r.svg = [
        Math.min(r.svg[0], x.svg - d.maxW),
        Math.max(r.svg[1], x.svg - d.maxW),
      ];
    }
    examples[kind] = examples[kind] ?? [];
    examples[kind].push({
      cfg: d.cfg,
      label: d.label,
      maxW: d.maxW,
      table: d.table,
      svg: d.svg,
      decisions: ex,
    });
  }
  return { kinds, examples, ranges };
}

function report(r: Result) {
  console.log(
    '\n1. Widths, table against SVG (covered lines, all sizes and faces)'
  );
  const pooled: Record<string, number[]> = { latin: [], arabic: [], mixed: [] };
  const fallback: number[] = [];
  const perCfg: string[] = [];
  for (const [cfg, w] of Object.entries(r.widths)) {
    const errs: number[] = [];
    lines.forEach((l, i) => {
      const e = (w.table[i] ?? 0) - (w.svg[i] ?? 0);
      if (!r.covered[i]) {
        fallback.push(e);
        return;
      }
      pooled[category(l)]?.push(e);
      errs.push(e);
    });
    perCfg.push(`  ${cfg.padEnd(8)} ${stats(errs)}`);
  }
  for (const [k, v] of Object.entries(pooled))
    console.log(`  ${k.padEnd(7)} ${stats(v)}`);
  console.log(`  fallback (estimates) ${stats(fallback)}`);
  for (const p of perCfg) console.log(p);

  console.log(`\n2. Wraps: ${r.compared} compared`);
  const covered = r.diffs.filter(d => d.covered);
  console.log(
    `  differ from SVG-width wraps: ${covered.length} covered, ${r.diffs.length - covered.length} with fallback text`
  );
  const c = classify(covered);
  for (const [k, n] of Object.entries(c.kinds))
    console.log(
      `  ${n}  ${k}; minus the limit: exact ${fmt(c.ranges[k]?.exact)}, SVG ${fmt(c.ranges[k]?.svg)}`
    );
  for (const [k, ex] of Object.entries(c.examples))
    for (const e of ex.slice(0, k === 'real' ? 20 : 4))
      console.log(`    [${k}] ${JSON.stringify(e)}`);

  console.log(
    `\n3. The spike's ${r.spike.length} wraps, re-run with the merged fonts and these tables`
  );
  const still = r.spike.filter(s => !s.same);
  console.log(
    `  ${r.spike.length - still.length} now wrap the same as SVG; ${still.length} still differ`
  );
  const s = classify(still);
  for (const [k, n] of Object.entries(s.kinds))
    console.log(
      `  ${n}  ${k}; minus the limit: exact ${fmt(s.ranges[k]?.exact)}, SVG ${fmt(s.ranges[k]?.svg)}`
    );
  for (const x of r.spike.filter(x => x.same))
    console.log(
      `    now the same: ${x.cfg} at ${x.maxW}: ${JSON.stringify(x.label)}`
    );
  for (const [k, ex] of Object.entries(s.examples))
    for (const e of ex.slice(0, k === 'real' ? 20 : 3))
      console.log(`    [${k}] ${JSON.stringify(e)}`);
}
