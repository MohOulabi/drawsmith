import { describe, expect, it } from 'vitest';

import { commandRegistry } from '../parts/commands';
import { registriesOf } from '../parts/resolve';
import { ACME_COMMANDS, ACME_RULES, ACME_SHAPES } from '../parts/test-parts';
import type { DefinitionsError } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import type { IconSet } from './icons';
import { combinePacks, type Pack } from './packs';

/* Packs joined into one set of lists: order kept, a repeated name refused
   as a list that holds one twice is, icons combined the one way. */

const HEX: ShapeDefinition = {
  name: 'custom:hex',
  size: { w: 100, h: 60 },
  outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
};

/** A set with one glyph under `name`. */
function icons(name: string, label: string): IconSet {
  const glyph = {
    viewBox: [0, 0, 24, 24] as [number, number, number, number],
    paths: [{ d: 'M0,0 H24', paint: 'stroke' as const }],
  };
  return {
    label,
    has: n => n === name,
    get: n => (n === name ? glyph : undefined),
  };
}

const ACME: Pack = {
  shapes: ACME_SHAPES,
  rules: ACME_RULES,
  commands: ACME_COMMANDS,
  icons: icons('server', 'Acme'),
};
const SHAPES_ONLY: Pack = { shapes: [HEX], icons: icons('gear', 'Tools') };

describe('packs combined', () => {
  it('join each list in the order given and are usable as they are', () => {
    const all = combinePacks([SHAPES_ONLY, ACME]);
    expect(all.shapes?.map(s => s.name)).toEqual([
      'custom:hex',
      'custom:acme/service',
    ]);
    expect(all.rules).toEqual(ACME_RULES);
    expect(all.commands).toEqual(ACME_COMMANDS);
    expect(registriesOf(all).shapes.has('custom:hex')).toBe(true);
    expect(commandRegistry(all.commands).has('custom:acme/assign-owner')).toBe(
      true
    );
  });

  it('leave out a list no pack gives, and give nothing for no packs', () => {
    const all = combinePacks([SHAPES_ONLY, {}]);
    expect(Object.keys(all).sort()).toEqual(['icons', 'shapes']);
    expect(combinePacks([])).toEqual({});
  });

  it('make the icon sets one, the first that has a name winning', () => {
    const one = combinePacks([SHAPES_ONLY, { rules: ACME_RULES }]);
    expect(one.icons).toBe(SHAPES_ONLY.icons);
    const both = combinePacks([
      SHAPES_ONLY,
      ACME,
      { icons: icons('gear', 'Late') },
    ]);
    expect(both.icons?.has('gear')).toBe(true);
    expect(both.icons?.has('server')).toBe(true);
    expect(both.icons?.has('cloud')).toBe(false);
    expect(both.icons?.sets?.map(s => s.label)).toEqual([
      'Tools',
      'Acme',
      'Late',
    ]);
  });

  it('refuse a name two packs share, naming both, and combine nothing', () => {
    const again: Pack = { shapes: [{ ...HEX }], commands: ACME_COMMANDS };
    let error: Partial<DefinitionsError> = {};
    try {
      combinePacks([SHAPES_ONLY, ACME, again]);
    } catch (e) {
      error = e as DefinitionsError;
    }
    expect(error.problems).toEqual([
      'shapes[2]: custom:hex appears twice (packs[0] and packs[2])',
      'commands[1]: custom:acme/assign-owner appears twice (packs[1] and packs[2])',
    ]);
    expect(error.message).toContain('These definitions cannot be used');
  });

  it('refuse a name one pack gives twice', () => {
    expect(() => combinePacks([{ shapes: [HEX, HEX] }])).toThrow(
      'shapes[1]: custom:hex appears twice (packs[0])'
    );
  });
});
