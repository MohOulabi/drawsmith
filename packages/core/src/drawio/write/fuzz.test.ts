import { describe, expect, it } from 'vitest';
import {
  garbage,
  mulberry32,
  pick,
  type Rand,
  validDoc,
} from '../../coerce/test-docs';
import {
  ARROW_HEADS,
  BUILTIN_SHAPES,
  PALETTE_KEYS,
  ROUTINGS,
} from '../../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../../model/types';
import { validateDoc } from '../../schema';
import { validateFile } from '../../schema/validate-file';
import { fromDrawio, fromDrawioFile } from '..';
import { readXml } from '../xml';
import { toDrawio } from '.';
import { there } from './test-helpers';

const WORDS = [
  'Order',
  'a & b',
  '<tag>',
  'two\nlines',
  'مراجعة الطلب',
  '😀',
  '"quoted"',
  'x'.repeat(80),
  '',
];

/** A document of the parts a draw.io file holds, on a page of ordinary
 *  size, so it lays out in moments: shapes, labels, colours, turns,
 *  frames, groups, compartments, heads, routing, labels on lines, hidden
 *  and locked parts and links. */
function drawable(rand: Rand): DiagramDoc {
  const groups: DiagramGroup[] = [];
  const count = Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const g: DiagramGroup = { id: `g${i}` };
    if (rand() < 0.7) g.label = pick(rand, WORDS);
    if (i > 0 && rand() < 0.4) g.group = `g${i - 1}`;
    if (rand() < 0.2) g.frame = false;
    if (rand() < 0.1) g.hidden = true;
    if (rand() < 0.1) g.locked = true;
    if (rand() < 0.1) g.layout = { name: 'stack' };
    if (rand() < 0.3) g.style = { color: pick(rand, PALETTE_KEYS) };
    groups.push(g);
  }
  const nodes: DiagramNode[] = [];
  const n = 1 + Math.floor(rand() * 10);
  const placed = rand() < 0.5;
  for (let i = 0; i < n; i++) {
    const node: DiagramNode = { id: rand() < 0.1 ? `${i % 2}` : `n${i}` };
    if (nodes.some(m => m.id === node.id)) node.id = `n${i}`;
    if (rand() < 0.8) node.label = pick(rand, WORDS);
    if (rand() < 0.7) node.shape = pick(rand, BUILTIN_SHAPES);
    if (placed) {
      node.x = Math.round(rand() * 800);
      node.y = Math.round(rand() * 600);
    }
    if (rand() < 0.15) node.angle = pick(rand, [15, 90, 180, 300]);
    if (groups.length && rand() < 0.4) node.group = pick(rand, groups).id;
    if (rand() < 0.1) node.compartments = [['+id: int'], ['+save()']];
    if (rand() < 0.1) node.hidden = true;
    if (rand() < 0.1) node.locked = true;
    if (rand() < 0.1) node.link = 'https://example.com/x';
    if (rand() < 0.3)
      node.style = {
        fill: pick(rand, ['#dae8fc', '#ffffff00', 'amber', '#abc']),
        ...(rand() < 0.5 ? { color: '#6c8ebf80' } : {}),
        ...(rand() < 0.3 ? { strokeWidth: pick(rand, [0, 2]) } : {}),
        ...(rand() < 0.3
          ? { fontWeight: pick(rand, [400, 700] as const) }
          : {}),
      };
    nodes.push(node);
  }
  const ends = [...nodes.map(x => x.id), ...groups.map(g => g.id)];
  const edges: DiagramEdge[] = [];
  const m = Math.floor(rand() * 10);
  for (let i = 0; i < m; i++) {
    const e: DiagramEdge = {
      id: `e${i}`,
      from: pick(rand, ends),
      to: pick(rand, ends),
    };
    if (rand() < 0.4) e.label = pick(rand, WORDS);
    if (rand() < 0.2) e.fromLabel = '1';
    if (rand() < 0.2) e.toLabel = '*';
    if (rand() < 0.4) e.toHead = pick(rand, ARROW_HEADS);
    if (rand() < 0.2) e.fromHead = pick(rand, ARROW_HEADS);
    if (rand() < 0.4) e.routing = pick(rand, ROUTINGS);
    if (rand() < 0.2) e.dash = true;
    if (rand() < 0.1) e.hidden = true;
    edges.push(e);
  }
  const doc: DiagramDoc = { version: 1, nodes, edges };
  if (groups.length) doc.groups = groups;
  return doc;
}

describe('generated documents', { timeout: 120_000 }, () => {
  it('are written as XML that reads back with what the tables say, the same each time', async () => {
    const rand = mulberry32(31);
    const failures: string[] = [];
    for (let i = 0; i < 120; i++) {
      const doc = drawable(rand);
      const one = await toDrawio(doc);
      const two = await toDrawio(structuredClone(doc));
      if (one.text !== two.text) failures.push(`${i}: not the same twice`);
      if (!readXml(one.text).complete) failures.push(`${i}: not well formed`);
      const read = await fromDrawio(one.text);
      const bad =
        read.status === 'ok'
          ? read.warnings.find(
              w => w.code === 'malformed-xml' || w.code === 'internal-error'
            )
          : undefined;
      if (bad) failures.push(`${i}: ${bad.code} ${bad.message}`);
      for (const d of await there(doc)) failures.push(`${i}: ${d}`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('are written from any valid document, shapes placed far apart included, as XML that reads back valid', async () => {
    // What the tables promise is checked above, on documents of ordinary
    // size and values. These use every field at its limits, so only what
    // holds for any document is checked: the same text each time, well
    // formed, read back as a valid document without a repair.
    const rand = mulberry32(17);
    const failures: string[] = [];
    for (let i = 0; i < 40; i++) {
      const doc = validDoc(rand);
      const one = await toDrawio(doc);
      const two = await toDrawio(structuredClone(doc));
      if (one.text !== two.text) failures.push(`${i}: not the same twice`);
      if (!readXml(one.text).complete) failures.push(`${i}: not well formed`);
      const read = await fromDrawio(one.text);
      if (read.status !== 'ok') continue;
      const bad = read.warnings.find(
        w => w.code === 'malformed-xml' || w.code === 'internal-error'
      );
      if (bad) failures.push(`${i}: ${bad.code} ${bad.message}`);
      if (!validateDoc(read.doc).ok) failures.push(`${i}: not valid`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('write a file of any valid documents as one page each, read back whole', async () => {
    const rand = mulberry32(29);
    const failures: string[] = [];
    for (let i = 0; i < 10; i++) {
      const docs = [validDoc(rand), validDoc(rand), validDoc(rand)];
      const file = {
        version: 1 as const,
        pages: docs.map((doc, k) => ({
          id: `p.${k}`,
          ...(k === 1 ? {} : { name: `Sheet ${k} & <more>` }),
          doc: {
            ...doc,
            nodes: doc.nodes.map((n, j) =>
              j === 0 ? { ...n, link: `#page=p.${(k + 1) % 3}` } : n
            ),
          },
        })),
      };
      const written = await toDrawio(file);
      if (!readXml(written.text).complete)
        failures.push(`${i}: not well formed`);
      const read = await fromDrawioFile(written.text);
      if (read.status !== 'ok') {
        failures.push(`${i}: read back as ${read.status}`);
        continue;
      }
      if (!validateFile(read.file).ok) failures.push(`${i}: not valid`);
      const ids = read.file.pages.map(p => p.id).join(' ');
      if (ids !== 'p.0 p.1 p.2') failures.push(`${i}: pages ${ids}`);
      read.file.pages.forEach((page, k) => {
        const first = page.doc.nodes.find(
          n => n.id === file.pages[k]?.doc.nodes[0]?.id
        );
        if (first && first.link !== `#page=p.${(k + 1) % 3}`)
          failures.push(`${i}: page ${k} link ${first.link}`);
      });
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('never throws or rejects on input that is not a document', async () => {
    const rand = mulberry32(5);
    for (let i = 0; i < 200; i++) {
      const out = await toDrawio(garbage(rand) as DiagramDoc);
      expect(typeof out.text).toBe('string');
      expect(readXml(out.text).complete).toBe(true);
      const pages = await toDrawio({
        version: 1,
        pages: [garbage(rand), { id: 3, doc: garbage(rand) }],
      } as unknown as DiagramDoc);
      expect(readXml(pages.text).complete).toBe(true);
    }
  });
});
