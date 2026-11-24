import type { Scene } from '@drawsmith/core/svg';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCENE_WORD_LOSSES } from '../../../core/src/svg/scene-words.losses';
import { sceneWords } from '../../../core/src/svg/test-docs';
import { sceneOf, svgOf } from '../flatten/test-corpus';
import { renderPng } from './index';
import { decodePng, type Image } from './test-png';
import { probed, type ShadowProbe, shadowProbes } from './test-shadows';

/* The shadows of the scene words document, read from the pixels of its
   PNG. Unlike the hash of the whole picture, this does not depend on the
   processor: it holds that each shadow is there, as deep as it should be
   near its body, that the one a small box would cut reaches as far as it
   should, and that nothing else is darkened. */
describe('shadows in a PNG', () => {
  let scene: Scene;
  let svg: string;
  let probes: ShadowProbe[];

  async function drawn(
    source: string,
    colors: 'light' | 'dark'
  ): Promise<Image> {
    return decodePng((await renderPng(source, { scale: 2, colors })).png);
  }

  /** How much darker than the ground each probe is, by its name. */
  function darker(image: Image): Record<string, number> {
    const at = (p: ShadowProbe): number =>
      probed(image, p, scene.viewBox, 2)[0];
    const ground = at(probes[0] as ShadowProbe);
    return Object.fromEntries(probes.map(p => [p.name, ground - at(p)]));
  }

  beforeAll(async () => {
    const built = await sceneOf(sceneWords().doc);
    if (!built) throw new Error('not laid out');
    scene = built;
    svg = svgOf(scene);
    probes = shadowProbes(scene);
  });

  it('keeps every shadow', () => {
    expect(SCENE_WORD_LOSSES.png.loses).not.toContain('shadow');
    expect(SCENE_WORD_LOSSES.flat.loses).not.toContain('shadow');
  });

  it('darkens the ground under each shadowed body, and nowhere else', async () => {
    const image = await drawn(svg, 'light');
    const by = darker(image);
    for (const p of probes) {
      const d = by[p.name] as number;
      if (p.expect.kind === 'shadow')
        expect(d, p.name).toBeGreaterThanOrEqual(p.expect.least);
      else if (p.expect.kind === 'bare' && p.name.startsWith('under'))
        expect(d, p.name).toBe(0);
      else if (p.expect.kind === 'as')
        expect(d, p.name).toBe(by[p.expect.probe]);
    }
  });

  it('leaves a shadowed body the colour it has without one, in both modes', async () => {
    // A filter left to work in linear light gives dark fills back a
    // level off, so a shadowed node would differ from its neighbour.
    for (const colors of ['light', 'dark'] as const) {
      const image = await drawn(svg, colors);
      const at = (name: string): number[] =>
        probed(
          image,
          probes.find(p => p.name === name) as ShadowProbe,
          scene.viewBox,
          2
        );
      expect(
        at('the body of the small node with the high shadow'),
        colors
      ).toEqual(at('a plain node'));
      expect(at('the member of the frame with a shadow'), colors).toEqual(
        at('a plain node')
      );
    }
  });

  it('draws the high shadow deeper than the low one', async () => {
    const by = darker(await drawn(svg, 'light'));
    expect(by['under the frame with the high shadow']).toBeGreaterThan(
      by['under the icon with the low shadow'] as number
    );
    // The faded node's shadow fades with it: about half the icon's.
    expect(by['under the faded node with the low shadow']).toBeLessThan(
      by['under the icon with the low shadow'] as number
    );
  });

  it("reaches as far as the small node's shadow should, which a region left to its default cuts off", async () => {
    const far = probes.filter(p => p.name.includes('far into'));
    expect(far).toHaveLength(2);
    const whole = darker(await drawn(svg, 'light'));
    // The same picture with each filter's region taken out, which is a
    // tenth of the box each way: the mistake the probes are there for.
    const cut = svg.replace(
      /(<filter id="[^"]+") x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+"/g,
      '$1'
    );
    expect(cut).not.toBe(svg);
    const clipped = darker(await drawn(cut, 'light'));
    for (const p of far) {
      expect(whole[p.name], p.name).toBeGreaterThanOrEqual(
        (p.expect as { least: number }).least
      );
      expect(clipped[p.name], `${p.name}, cut`).toBe(0);
    }
  });

  it('shows on the dark ground too, where a shadow can only darken a little', async () => {
    const by = darker(await drawn(svg, 'dark'));
    expect(by['under the frame with the high shadow']).toBeGreaterThanOrEqual(
      12
    );
    expect(
      by['under the small node with the high shadow']
    ).toBeGreaterThanOrEqual(12);
    expect(by['under the icon with the low shadow']).toBeGreaterThanOrEqual(5);
    expect(by['under the node whose shadow the theme lacks']).toBe(0);
  });
});
