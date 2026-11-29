import { describe, expect, it } from 'vitest';
import { fromMermaid } from '../../mermaid/from-mermaid';
import { asRegion } from '../../model/as-region';
import type { DiagramDoc } from '../../model/types';
import { fromPlantUML } from '../../plantuml/from-plantuml';
import { here, listFiles, readText } from '../../schema/test-files';
import { shapeRegistry } from '../../shapes/registry';
import { measure } from '../../svg/measure/measure';
import { buildScene } from '../../svg/scene/build';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import { layoutDoc } from '../layout-doc';
import { wordProblems } from './test-words';

/* Every sequence diagram of the corpus, measured with the real text
   tables, laid out and built, in both reading orders: none of its parts is
   drawn through its words. */

const CORPUS = here('../../../../corpus');
const FIXTURES = here('../layout/sequence/fixtures');
const MEASURER = createTableMeasurer(DEFAULT_FACES);
const SHAPES = shapeRegistry();

function fromFile(file: string): DiagramDoc {
  const text = readText(file);
  if (file.endsWith('.json')) return JSON.parse(text) as DiagramDoc;
  const out = file.endsWith('.puml') ? fromPlantUML(text) : fromMermaid(text);
  if (out.status !== 'ok') throw new Error(`${file} not read`);
  return out.doc;
}

const FILES: [string, DiagramDoc][] = [
  ...listFiles(`${CORPUS}/mermaid/sequence`, '.mmd'),
  `${CORPUS}/mermaid/messy/sequence-with-explanations.mmd`,
  ...listFiles(`${CORPUS}/plantuml/sequence`, '.puml'),
  ...listFiles(`${CORPUS}/json/sequence`, '.json'),
  `${CORPUS}/json/regions/sequence-beside-flowchart.json`,
  `${CORPUS}/json/regions/regions-joined.json`,
  `${CORPUS}/json/templates/sample.json`,
  ...listFiles(FIXTURES, '.json'),
].map(f => [f.split('/').slice(-2).join('/'), fromFile(f)]);

async function problems(doc: DiagramDoc): Promise<string[]> {
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  const out = await layoutDoc(doc, measured.sizes, { shapes: SHAPES });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  const scene = buildScene(doc, measured, out.geometry, { shapes: SHAPES });
  return wordProblems(doc, measured, out.geometry, scene);
}

describe('the words of a sequence diagram', () => {
  it('has diagrams to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(20);
  });

  it.each(FILES)('%s has nothing drawn through its words', async (_, doc) => {
    expect(await problems(doc)).toEqual([]);
    const turned: DiagramDoc = {
      ...doc,
      direction: doc.direction === 'RL' ? 'LR' : 'RL',
    };
    expect(await problems(turned)).toEqual([]);
  });

  it.each(FILES.filter(([, d]) => !(d.groups ?? []).some(g => g.layout)))(
    '%s as a region beside a box has nothing drawn through its words',
    async (_, doc) => {
      const region = asRegion(doc);
      const canvas: DiagramDoc = {
        ...region,
        nodes: [
          {
            id: 'beside',
            label: 'A box beside it',
            x: -400,
            y: 0,
            w: 160,
            h: 60,
          },
          ...region.nodes,
        ],
      };
      expect(await problems(canvas)).toEqual([]);
    }
  );
});
