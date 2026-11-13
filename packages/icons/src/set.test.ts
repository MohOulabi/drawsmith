import { describe, expect, it } from 'vitest';
import { builtinIconSet } from './all';
import { BUILTIN_ICONS } from './builtins';
import { cloudIcon, databaseIcon, serverIcon } from './glyphs';
import { combineIconSets, createIconSet } from './set';

describe('createIconSet', () => {
  it('holds the icons given, by name, with aliases', () => {
    const set = createIconSet([serverIcon, databaseIcon], {
      aliases: { db: 'database', nowhere: 'cloud' },
    });
    expect(set.has('server')).toBe(true);
    expect(set.get('db')).toBe(databaseIcon);
    expect(set.has('nowhere')).toBe(false);
    expect(set.has('cloud')).toBe(false);
  });

  it('combines sets, the first that has a name winning', () => {
    const a = createIconSet([serverIcon]);
    const b = createIconSet([{ ...cloudIcon, name: 'server' }, databaseIcon]);
    const both = combineIconSets(a, b);
    expect(both.get('server')).toBe(serverIcon);
    expect(both.get('database')).toBe(databaseIcon);
    expect(both.has('cloud')).toBe(false);
  });
});

describe('the built-in icons', () => {
  it('has every name once, each from Lucide or Phosphor', () => {
    const names = BUILTIN_ICONS.map(i => i.name);
    expect(new Set(names).size).toBe(names.length);
    for (const icon of BUILTIN_ICONS) {
      expect(['lucide', 'phosphor']).toContain(icon.library);
      expect(icon.paths.length).toBeGreaterThan(0);
    }
  });

  it('keeps the names documents have always used', () => {
    for (const name of [
      'server',
      'cloud',
      'container',
      'cluster',
      'loadbalancer',
      'service',
      'api',
      'bolt',
      'cpu',
      'network',
      'router',
      'switch',
      'globe',
      'database',
      'storage',
      'queue',
      'folder',
      'file',
      'package',
      'desktop',
      'laptop',
      'mobile',
      'tablet',
      'browser',
      'printer',
      'wifi',
      'camera',
      'user',
      'users',
      'actor',
      'robot',
      'badge',
      'building',
      'lock',
      'key',
      'shield',
      'firewall',
      'certificate',
      'eye',
      'mail',
      'chat',
      'broadcast',
      'bell',
      'link',
      'sync',
      'branch',
      'terminal',
      'rocket',
      'gear',
      'bug',
      'chart',
      'clock',
      'calendar',
      'warning',
      'search',
      'filter',
      'card',
      'cart',
      'pin',
      'bulb',
    ])
      expect(builtinIconSet.has(name), name).toBe(true);
  });

  it("draws Mermaid's architecture names", () => {
    for (const name of ['cloud', 'database', 'disk', 'internet', 'server'])
      expect(builtinIconSet.has(name), name).toBe(true);
  });
});
