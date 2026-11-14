// Contrast inside drawings, light and dark:
//
//   bun scripts/svg/contrast.ts [--all] [--lines]
//
// Draws the corpus as the gallery does (Mermaid, the icon diagrams, the
// JSON corpus laid out or on a grid, and the built-in samples) and a sheet
// of every palette key and a few hex colours on every kind of element, in
// the default theme and in a host theme with pale pigments, and reads every
// line of text against what is painted behind it and every line and
// outline against its ground (see `lib/contrast.ts`). Text under 4.5 to 1
// (3 to 1 at 24 px, or 18.66 px bold) fails, naming the diagram, the
// element and the two colours; so does a line or outline under 3 to 1.
//
// A colour the document or the host chose itself (a text colour the
// document names; a line in the document's own hex or a host theme's
// pigment, or on a fill the document names) is drawn as told, and text
// on a fill where neither of the theme's two inks reaches the bar is drawn
// in the better of them: both are listed, and do not fail.
//
// Marks are measured too: the sheet is drawn again with every node and
// edge marked, in a theme whose marks fill nodes with each palette key and
// a hex colour and draw lines in them. A label on a marked fill takes the
// ink the engine chooses for it, so it fails under the bar as any other
// such text does; a colour the mark names itself is the host's choice.
// --all prints every reading under 7 to 1 as well, for looking.

import { PALETTE_KEYS } from '../../src/model/constants.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { markScene } from '../../src/svg/scene/marks.ts';
import type { Scene } from '../../src/svg/scene/types.ts';
import { samples } from '../../src/svg/test-docs.ts';
import { contrast } from '../../src/theme/color.ts';
import {
  type ColorMode,
  createTheme,
  DEFAULT_THEME,
  type Theme,
} from '../../src/theme/theme.ts';
import { type Reading, readScene } from './lib/contrast.ts';
import { sheetDocs } from './lib/contrast-sheet.ts';
import { corpusInputs, mermaidSources } from './lib/corpus.ts';
import { sceneOf, sceneOfMermaid } from './lib/laid-out.ts';
import { type Input, sceneFor } from './lib/pipeline.ts';

const all = process.argv.includes('--all');

/** A host's own theme whose pigments are pale in light and dark in dark,
 *  the hardest case for text drawn in a pigment's colour. */
const PALE: Theme = createTheme({
  light: {
    palette: {
      slate: '#b8b8c0',
      rose: '#f4a3b4',
      amber: '#f5c542',
      emerald: '#7ee0a1',
      teal: '#6fd6d0',
      sky: '#9cc8f5',
      indigo: '#a9b0f0',
      violet: '#d0a8f0',
    },
  },
  dark: {
    palette: {
      slate: '#4a4a52',
      rose: '#7a2e3e',
      amber: '#6e5410',
      emerald: '#1f5e3a',
      teal: '#1d5754',
      sky: '#2a4f78',
      indigo: '#363d80',
      violet: '#5a3478',
    },
  },
});

/** A host theme whose marks fill nodes with every palette key and a hex
 *  colour, leaving their text to the engine, and draw lines in them; and
 *  one word that names a text colour of its own. */
const MARK_WORDS = [...PALETTE_KEYS, 'hex'] as const;
const MARKED: Theme = createTheme({
  marks: {
    ...Object.fromEntries(
      MARK_WORDS.map(k => [
        k,
        {
          fill: k === 'hex' ? '#1f4f6f' : k,
          color: k === 'hex' ? '#1f4f6f' : k,
          strokeWidth: 2,
        },
      ])
    ),
    named: { textColor: 'violet' },
  },
});

interface Drawn {
  name: string;
  scene: Scene;
  theme: Theme;
  doc?: DiagramDoc;
  corpus: boolean;
  /** The marks drawn into the scene, when there are any. */
  marks?: Record<string, string>;
}

const started = performance.now();
const drawn: Drawn[] = [];
for (const m of mermaidSources()) {
  const out = await sceneOfMermaid(m.text);
  if (out.scene)
    drawn.push({
      name: `mermaid/${m.name}`,
      scene: out.scene,
      theme: DEFAULT_THEME,
      ...(out.doc && { doc: out.doc }),
      corpus: true,
    });
}
const iconic = mermaidSources().filter(
  m => m.name.startsWith('architecture') || /^\s*actor\s/m.test(m.text)
);
for (const m of iconic) {
  const out = await sceneOfMermaid(m.text, 'builtin');
  if (out.scene)
    drawn.push({
      name: `icons/mermaid/${m.name}`,
      scene: out.scene,
      theme: DEFAULT_THEME,
      ...(out.doc && { doc: out.doc }),
      corpus: true,
    });
}
const gridded: Input[] = [];
for (const input of corpusInputs()) {
  const icons = input.doc.nodes.some(n => n.icon) ? 'builtin' : undefined;
  const out = await sceneOf(input.doc, icons);
  if (out.scene)
    drawn.push({
      name: `json/${input.name}`,
      scene: out.scene,
      theme: DEFAULT_THEME,
      doc: input.doc,
      corpus: true,
    });
  else gridded.push(input);
}
for (const input of [...samples(), ...gridded])
  drawn.push({
    name: `grid/${input.name}`,
    scene: sceneFor(input),
    theme: DEFAULT_THEME,
    doc: input.doc,
    corpus: true,
  });
for (const [label, theme] of [
  ['default', DEFAULT_THEME],
  ['pale', PALE],
] as const)
  for (const s of sheetDocs()) {
    const out = await sceneOf(s.doc, undefined, theme);
    if (out.scene)
      drawn.push({
        name: `${s.name} (${label} theme)`,
        scene: out.scene,
        theme,
        doc: s.doc,
        corpus: false,
      });
  }

for (const s of sheetDocs()) {
  const out = await sceneOf(s.doc, undefined, MARKED);
  if (!out.scene) continue;
  const ids = [...s.doc.nodes, ...s.doc.edges].map(e => e.id);
  for (const [i, word] of [...MARK_WORDS, 'named'].entries()) {
    // Every element marked, a different word on each in turn.
    const marks = Object.fromEntries(
      ids.map((id, j) => [
        id,
        [...MARK_WORDS, 'named'][(i + j) % (MARK_WORDS.length + 1)] as string,
      ])
    );
    drawn.push({
      name: `${s.name} (marked from ${word})`,
      scene: markScene(out.scene, marks, MARKED),
      theme: MARKED,
      doc: s.doc,
      corpus: false,
      marks,
    });
  }
}

/** A fill the document names: its own hex, or a palette colour used
 *  whole, as written in the scene. */
const NAMED_FILL = /^(#|var\(--drawsmith-[a-z]+\)$)/;

/** Whether the colour was the author's or the host's to choose: text in
 *  a text colour the document names; a line in a colour the document
 *  writes as hex or in a host theme's pigment, or on a fill the document
 *  names. The engine draws such colours as it was told. */
function chosenByAuthor(d: Drawn, r: Reading): boolean {
  if (r.what === 'line')
    return (
      r.fgValue.startsWith('#') ||
      NAMED_FILL.test(r.bgValue ?? '') ||
      d.theme !== DEFAULT_THEME
    );
  if (!d.doc) return false;
  const [kind] = r.item.split(':');
  // `kind:id:part`, where an id may hold colons itself (`link:0`).
  const id = r.item.slice((kind?.length ?? 0) + 1, r.item.lastIndexOf(':'));
  const mark = d.marks?.[id];
  if (mark !== undefined && d.theme.marks?.[mark]?.textColor !== undefined)
    return true;
  const list =
    kind === 'node'
      ? d.doc.nodes
      : kind === 'edge'
        ? d.doc.edges
        : kind === 'group'
          ? (d.doc.groups ?? [])
          : [];
  const style = (
    list as { id: string; style?: { textColor?: unknown } }[]
  ).find(e => e.id === id)?.style;
  return style?.textColor !== undefined;
}

/** Whether text sits on a ground where neither of the theme's two inks
 *  reaches its bar: the engine draws the better of them, and nothing it
 *  could choose would read better. */
function pastTheInks(d: Drawn, r: Reading): boolean {
  if (r.what !== 'text') return false;
  const best = Math.max(
    contrast(d.theme.light.ink, r.bg),
    contrast(d.theme.dark.ink, r.bg)
  );
  return best < r.bar;
}

let failures = 0;
const rows: string[] = [];
const authored: string[] = [];
const limits: string[] = [];
const seen = new Set<string>();
let readings = 0;
for (const d of drawn)
  for (const mode of ['light', 'dark'] as ColorMode[])
    for (const r of readScene(d.scene, d.theme, mode)) {
      readings++;
      const fails = r.ratio < r.bar;
      if (!fails && !(all && r.ratio < 7)) continue;
      /* One row per diagram, mode, element and colours. */
      const key = `${d.name} ${mode} ${r.item} ${r.what} ${r.fg} ${r.bg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const row = `${d.name} ${mode}: ${r.item} ${r.what} ${JSON.stringify(r.detail.slice(0, 40))} ${r.fg} on ${r.bg} = ${r.ratio.toFixed(2)} (bar ${r.bar}) [${r.fgValue}${r.bgValue ? ` on ${r.bgValue}` : ''}]`;
      if (fails && chosenByAuthor(d, r)) authored.push(row);
      else if (fails && pastTheInks(d, r)) limits.push(row);
      else {
        if (fails) failures++;
        rows.push(`${fails ? 'FAIL' : 'low '} ${row}`);
      }
    }
for (const row of rows) console.log(row);
if (limits.length) {
  console.log(
    `\n${limits.length} under the bar on a fill where neither of the theme's inks reaches it (not failed):`
  );
  for (const row of limits) console.log(`  ${row}`);
}
if (authored.length) {
  console.log(
    `\n${authored.length} under the bar in a colour the document or the host chose (not failed):`
  );
  for (const row of authored) console.log(`  ${row}`);
}
const ms = Math.round(performance.now() - started);
console.log(
  `\n${drawn.length} drawings, ${readings} readings in light and dark, ${failures} under the bar, in ${ms} ms`
);
if (failures > 0) process.exit(1);
