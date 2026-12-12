import { describe, expect, it } from 'vitest';
import { fromDrawio } from '.';

/* The values a warning carries beside its sentence, so a host can say it
   in its own words. */

function file(cells: string, pages = 1): string {
  const page = (i: number) =>
    `<diagram id="p${i}" name="Page ${i + 1}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram>`;
  return `<mxfile>${Array.from({ length: pages }, (_, i) => page(i)).join('')}</mxfile>`;
}

const box = (id: string, style: string, value = id) =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>`;

async function warnings(text: string) {
  const out = await fromDrawio(text);
  if (out.status !== 'ok') throw new Error(out.status);
  return out.warnings;
}

describe('draw.io warnings', () => {
  it('carry the shape the file names and the one drawn instead', async () => {
    const list = await warnings(
      file(
        box('a', 'shape=mxgraph.nothing.here;') + box('b', 'shape=datastore;')
      )
    );
    expect(list.find(w => w.code === 'unknown-shape')).toMatchObject({
      id: 'a',
      given: 'mxgraph.nothing.here',
    });
    expect(list.find(w => w.code === 'approximate-shape')).toMatchObject({
      id: 'b',
      given: 'datastore',
      drawnAs: 'cylinder',
    });
  });

  it('carry the style keys left out, each once', async () => {
    const list = await warnings(
      file(
        box(
          'a',
          'fontStyle=6;gradientColor=#ffffff;gradientDirection=radial;glass=1;'
        )
      )
    );
    expect(list.find(w => w.code === 'style-dropped')).toMatchObject({
      id: 'a',
      given: 'glass, gradientDirection',
    });
  });

  it('carry the value that could not be read', async () => {
    const list = await warnings(file(box('a', 'fillColor=notacolour;')));
    expect(list.find(w => w.code === 'invalid-value')).toMatchObject({
      id: 'a',
      given: 'fillColor=notacolour',
    });
  });

  it('carry the arrowhead and the routing as written', async () => {
    const list = await warnings(
      file(
        box('a', '') +
          box('b', '') +
          '<mxCell id="e" style="endArrow=nosuchhead;edgeStyle=nosuchstyle;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>'
      )
    );
    expect(list.find(w => w.code === 'approximate-head')).toMatchObject({
      id: 'e',
      given: 'nosuchhead',
    });
    expect(list.find(w => w.code === 'approximate-routing')).toMatchObject({
      id: 'e',
      given: 'nosuchstyle',
      drawnAs: 'orthogonal',
    });
  });

  it('carry how many pages there are and which was read', async () => {
    const list = await warnings(file(box('a', ''), 3));
    expect(list.find(w => w.code === 'other-pages')).toMatchObject({
      count: 3,
      page: 'Page 1',
    });
    const missing = await fromDrawio(file(box('a', ''), 2), {
      page: 'Nowhere',
    });
    if (missing.status !== 'ok') throw new Error(missing.status);
    expect(
      missing.warnings.find(w => w.code === 'page-not-found')
    ).toMatchObject({ page: 'Nowhere' });
  });

  it('count the warnings not listed', async () => {
    let cells = '';
    for (let i = 0; i < 520; i++) cells += box(`n${i}`, 'shape=mxgraph.none;');
    const list = await warnings(file(cells));
    const last = list.at(-1);
    expect(last?.code).toBe('too-many-warnings');
    // 520 shapes, one warning each, and 500 listed.
    expect(last?.count).toBe(20);
  });
});
