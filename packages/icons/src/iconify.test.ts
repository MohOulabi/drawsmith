import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ICON_LICENSES,
  type IconifyJson,
  IconLicenseError,
  iconifyIconSet,
} from './iconify';

function set(
  spdx: string | undefined,
  extra: Partial<IconifyJson> = {}
): IconifyJson {
  return {
    prefix: 'acme',
    info: spdx === undefined ? {} : { license: { spdx, title: spdx } },
    width: 24,
    height: 24,
    icons: {
      box: { body: '<path fill="currentColor" d="M2 2h20v20H2z"/>' },
      arrow: { body: '<path fill="currentColor" d="M2 12h16l-4-4"/>' },
      evil: { body: '<path d="M0 0h4v4z" onclick="steal()"/>' },
      script: { body: '<script>alert(1)</script>' },
      far: { body: '<image href="https://example.com/a.png"/>' },
      huge: { body: `<path d="M0 0${'l1 1'.repeat(20_000)}"/>` },
    },
    aliases: {
      'arrow-left': { parent: 'arrow', hFlip: true },
      loop: { parent: 'loop' },
    },
    ...extra,
  };
}

describe('iconifyIconSet', () => {
  it('rejects a GPL set with a clear message', () => {
    expect(() => iconifyIconSet(set('GPL-2.0-only'))).toThrow(IconLicenseError);
    expect(() => iconifyIconSet(set('GPL-2.0-only'))).toThrow(
      /licensed GPL-2.0-only, which is not on the allowed list/
    );
  });

  it('rejects a set that states no licence, and non-commercial ones', () => {
    expect(() => iconifyIconSet(set(undefined))).toThrow(
      /does not state its licence/
    );
    expect(() => iconifyIconSet(set('CC-BY-NC-4.0'))).toThrow(IconLicenseError);
    expect(() => iconifyIconSet(set('CC-BY-SA-4.0'))).toThrow(IconLicenseError);
  });

  it('allows the default licences, and others only when named', () => {
    for (const spdx of DEFAULT_ICON_LICENSES)
      expect(() => iconifyIconSet(set(spdx))).not.toThrow();
    expect(() => iconifyIconSet(set('CC-BY-4.0'))).toThrow(IconLicenseError);
    expect(() =>
      iconifyIconSet(set('CC-BY-4.0'), { licenses: ['CC-BY-4.0'] })
    ).not.toThrow();
  });

  it('rejects what is not an Iconify set', () => {
    expect(() => iconifyIconSet({} as IconifyJson)).toThrow(
      /Not an Iconify icon set/
    );
    expect(() =>
      iconifyIconSet({ prefix: '../x', icons: {} } as unknown as IconifyJson)
    ).toThrow(/Not an Iconify icon set/);
  });

  it('names icons with the prefix and reads them as paths', () => {
    const icons = iconifyIconSet(set('MIT'));
    expect(icons.has('acme:box')).toBe(true);
    expect(icons.has('box')).toBe(false);
    expect(icons.has('other:box')).toBe(false);
    const g = icons.get('acme:box');
    expect(g?.viewBox).toEqual([0, 0, 24, 24]);
    expect(g?.paths[0]).toEqual({ d: 'M2 2h20v20H2z', paint: 'fill' });
    expect(icons.names()).toContain('acme:arrow-left');
  });

  it('flips an alias, and stops at a loop', () => {
    const icons = iconifyIconSet(set('MIT'));
    expect(icons.get('acme:arrow-left')?.paths[0]?.d).toBe('M22 12L6 12L10 8');
    expect(icons.has('acme:loop')).toBe(false);
    expect(icons.explain('acme:loop')).toMatch(/loop/);
  });

  it('refuses hostile icons and says why', () => {
    const icons = iconifyIconSet(set('MIT'));
    for (const [name, why] of [
      ['evil', 'event handler'],
      ['script', 'script'],
      ['far', 'embeds an image'],
      ['huge', 'too long'],
    ] as const) {
      expect(icons.has(`acme:${name}`)).toBe(false);
      expect(icons.get(`acme:${name}`)).toBeUndefined();
      expect(icons.explain(`acme:${name}`)).toContain(why);
    }
  });

  it('keeps colours for a multi-colour set', () => {
    const icons = iconifyIconSet(
      set('MIT', {
        info: { license: { spdx: 'MIT' }, palette: true },
        icons: {
          two: {
            body: '<path fill="#f00" d="M0 0h4v4z"/><path fill="#00f" d="M5 5h4v4z"/>',
          },
        },
      })
    );
    expect(icons.get('acme:two')?.paths.map(p => p.color)).toEqual([
      '#ff0000',
      '#0000ff',
    ]);
  });
});

describe('what a picker shows for an Iconify set', () => {
  it('is the name the set gives itself, unless a label is given', () => {
    const named = set('MIT', {
      info: { name: 'Acme Icons', license: { spdx: 'MIT' } },
    });
    expect(iconifyIconSet(named).label).toBe('Acme Icons');
    expect(iconifyIconSet(named, { label: 'Ours' }).label).toBe('Ours');
    expect(iconifyIconSet(set('MIT')).label).toBeUndefined();
  });
});
