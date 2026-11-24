import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import type { IconSet } from '../icons';

const SERVER = {
  viewBox: [0, 0, 24, 24] as const,
  paths: [{ d: 'M2 2h20v8H2z', paint: 'stroke' as const }],
};

const ICONS: IconSet = {
  has: name => name === 'server' || name === 'broken',
  get: name =>
    name === 'server'
      ? SERVER
      : name === 'broken'
        ? {
            viewBox: [0, 0, 24, 24],
            paths: [{ d: 'not a path', paint: 'fill' }],
          }
        : undefined,
};

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', icon: 'server' },
    { id: 'b', label: 'B', icon: 'sever' },
    { id: 'c', label: 'C', icon: 'sever', shape: 'icon' },
    { id: 'd', label: 'D', icon: 'broken' },
    { id: 'e', label: 'E' },
  ],
  edges: [],
};

async function said(
  doc: DiagramDoc,
  icons?: IconSet
): Promise<(string | undefined)[][]> {
  const r = await renderDiagram(doc, icons ? { icons } : {});
  if (r.status !== 'ok') throw new Error(r.status);
  return r.warnings.map(w => [w.from, w.code, w.id, w.message]);
}

describe('icon-not-drawn', () => {
  it('is said once for each icon name no set draws, naming its nodes', async () => {
    expect(await said(DOC, ICONS)).toEqual([
      [
        'layout',
        'icon-not-drawn',
        'b',
        'No icon set given has an icon "sever" that can be drawn (b, c), so its nodes are drawn without an icon.',
      ],
      [
        'layout',
        'icon-not-drawn',
        'd',
        'No icon set given has an icon "broken" that can be drawn (d), so its nodes are drawn without an icon.',
      ],
    ]);
  });

  it('is said of every icon when no set is given', async () => {
    expect((await said(DOC)).map(w => [w[1], w[2], w[3]])).toEqual([
      [
        'icon-not-drawn',
        'a',
        'No icon set was given, so the icon "server" (a) is not drawn.',
      ],
      [
        'icon-not-drawn',
        'b',
        'No icon set was given, so the icon "sever" (b, c) is not drawn.',
      ],
      [
        'icon-not-drawn',
        'd',
        'No icon set was given, so the icon "broken" (d) is not drawn.',
      ],
    ]);
  });

  it('is not said when every icon is drawn, or of a hidden node', async () => {
    const drawn: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', icon: 'server' },
        { id: 'h', label: 'H', icon: 'sever', hidden: true },
      ],
      edges: [],
    };
    expect(await said(drawn, ICONS)).toEqual([]);
  });

  it('is not said of an actor, which has a figure of its own', async () => {
    const actor: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [{ id: 'u', label: 'User', shape: 'lifeline', icon: 'user' }],
      edges: [],
    };
    expect(await said(actor)).toEqual([]);
  });
});
