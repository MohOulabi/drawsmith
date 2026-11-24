// Where to look in a picture of the scene words document for its shadows,
// shared by the PNG tests and the comparison with Chrome. Test use only.

import type { Scene, SceneElement } from '@drawsmith/core/svg';
import {
  elementExtent,
  emptyExtent,
  IDENTITY,
} from '../../../core/src/svg/extent';
import type { Image } from './test-png';

/** A point of the picture, in canvas units, and what is expected there. */
export interface ShadowProbe {
  name: string;
  x: number;
  y: number;
  /**
   * `ground`: the bare canvas. `shadow`: darker than the ground by at
   * least `least` levels of 255, in light mode at 2x. `bare`: the same
   * as the ground. `as`: the same as the probe named.
   */
  expect:
    | { kind: 'ground' }
    | { kind: 'shadow'; least: number }
    | { kind: 'bare' }
    | { kind: 'as'; probe: string };
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The box round the paths of the first element of an item that
 *  `pick` accepts, or of the whole item. */
function boxOf(
  scene: Scene,
  part: string,
  id: string,
  pick?: (el: SceneElement) => boolean
): Box {
  const item = scene.items.find(i => i.part === part && i.id === id);
  if (!item) throw new Error(`no ${part} ${id}`);
  const find = (els: SceneElement[]): SceneElement | undefined => {
    for (const el of els) {
      if (pick?.(el)) return el;
      const inner = el.type === 'g' ? find(el.children) : undefined;
      if (inner) return inner;
    }
    return undefined;
  };
  const e = emptyExtent();
  const from = pick ? find(item.elements) : undefined;
  for (const el of from ? [from] : item.elements)
    elementExtent(e, el, IDENTITY);
  return e;
}

/**
 * The probes for the scene of the scene words document. Each one near a
 * body sits 2 units below its outline's middle line, which is between 1
 * and 2 units outside the outline itself: further out the low shadow is
 * a few levels at most. The small node has two more, as far out as its
 * shadow can still be told from the ground: a filter region too small
 * for it cuts the shadow off before them, and they read as the ground.
 */
export function shadowProbes(scene: Scene): ShadowProbe[] {
  const vb = scene.viewBox;
  const low = boxOf(scene, 'node', 'low-faded');
  const small = boxOf(scene, 'node', 'small');
  const disc = boxOf(
    scene,
    'node',
    'glyph',
    el => el.type === 'g' && el.className === 'drawsmith-icon'
  );
  const frame = boxOf(scene, 'frame', 'cast');
  const unknown = boxOf(scene, 'node', 'unknown');
  const held = boxOf(scene, 'node', 'held');
  const plain = boxOf(scene, 'node', 'plain');
  const mid = (b: Box): number => (b.x0 + b.x1) / 2;
  return [
    { name: 'ground', x: vb.x + 3, y: vb.y + 3, expect: { kind: 'ground' } },
    {
      name: 'under the faded node with the low shadow',
      x: mid(low),
      y: low.y1 + 2,
      expect: { kind: 'shadow', least: 8 },
    },
    {
      name: 'under the small node with the high shadow',
      x: mid(small),
      y: small.y1 + 2,
      expect: { kind: 'shadow', least: 16 },
    },
    {
      name: 'under the icon with the low shadow',
      x: mid(disc),
      y: disc.y1 + 2,
      expect: { kind: 'shadow', least: 8 },
    },
    {
      name: 'under the frame with the high shadow',
      x: mid(frame),
      y: frame.y1 + 2,
      expect: { kind: 'shadow', least: 16 },
    },
    {
      // Its own height below it: the shadow is moved 6 down, so this is
      // one deviation past its lower edge.
      name: "below the small node, far into its shadow's reach",
      x: mid(small),
      y: small.y1 + 14,
      expect: { kind: 'shadow', least: 5 },
    },
    {
      name: "beside the small node, far into its shadow's reach",
      x: small.x1 + 8,
      y: (small.y0 + small.y1) / 2 + 6,
      expect: { kind: 'shadow', least: 3 },
    },
    {
      name: 'under the node whose shadow the theme lacks',
      x: mid(unknown),
      y: unknown.y1 + 2,
      expect: { kind: 'bare' },
    },
    {
      name: 'a plain node',
      x: plain.x0 + 12,
      y: plain.y0 + 12,
      expect: { kind: 'bare' },
    },
    {
      // Under a filter and not: the same fill, to the level.
      name: 'the body of the small node with the high shadow',
      x: (small.x0 + small.x1) / 2,
      y: (small.y0 + small.y1) / 2,
      expect: { kind: 'as', probe: 'a plain node' },
    },
    {
      name: 'the member of the frame with a shadow',
      x: held.x0 + 12,
      y: held.y0 + 12,
      expect: { kind: 'as', probe: 'a plain node' },
    },
  ];
}

/** The red, green and blue at a probe, in an image drawn at `scale` from
 *  a picture whose view box starts at (`left`, `top`). */
export function probed(
  image: Image,
  probe: Pick<ShadowProbe, 'x' | 'y'>,
  view: { x: number; y: number },
  scale: number
): [number, number, number] {
  const px = Math.round((probe.x - view.x) * scale);
  const py = Math.round((probe.y - view.y) * scale);
  const at = (py * image.width + px) * 4;
  return [
    image.data[at] as number,
    image.data[at + 1] as number,
    image.data[at + 2] as number,
  ];
}
