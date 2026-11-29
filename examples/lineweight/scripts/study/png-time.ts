// How long a PNG of a shadowed document takes through resvg at 2x, with
// no shadow, with `low` and with `high` on every node. A measurement to
// run by hand, not a check. Run from examples/lineweight:
//   bun scripts/study/png-time.ts <doc.json> [--runs 3]
import { readFileSync } from 'node:fs';
import { renderDiagram } from '@drawsmith/core/render';
import { flattenSvg } from '@drawsmith/export';
import { renderPng } from '@drawsmith/export/node';

const file = process.argv[2] as string;
const arg = (k: string): string | undefined =>
  process.argv.includes(k)
    ? process.argv[process.argv.indexOf(k) + 1]
    : undefined;
const runs = Number(arg('--runs') ?? 3);
const doc = JSON.parse(readFileSync(file, 'utf8')) as {
  nodes: { style?: Record<string, unknown> }[];
};
const load = (): string => {
  const out = Bun.spawnSync(['uptime']).stdout.toString().trim();
  return out.slice(out.indexOf('load'));
};
console.log(`${doc.nodes.length} nodes, ${load()}`);
console.log(
  '| Shadow | SVG kB | Flat SVG kB | Flatten ms | PNG ms (best) | All runs |'
);
console.log('| --- | ---: | ---: | ---: | ---: | --- |');
for (const shadow of ['none', 'low', 'high']) {
  const d = structuredClone(doc);
  for (const n of d.nodes) {
    if (shadow === 'none') delete n.style?.shadow;
    else n.style = { ...n.style, shadow };
  }
  const drawn = await renderDiagram(JSON.stringify(d), { colors: 'light' });
  if (drawn.status !== 'ok') throw new Error(drawn.status);
  const t0 = performance.now();
  const flat = flattenSvg(drawn.svg, { colors: 'light' });
  const flatMs = performance.now() - t0;
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await renderPng(drawn.svg, { scale: 2, colors: 'light' });
    times.push(performance.now() - t);
  }
  console.log(
    `| ${shadow} | ${(drawn.svg.length / 1024).toFixed(0)} | ${(flat.length / 1024).toFixed(0)} | ${flatMs.toFixed(0)} | ${Math.min(...times).toFixed(0)} | ${times.map(x => x.toFixed(0)).join(', ')} |`
  );
}
console.log(load());
