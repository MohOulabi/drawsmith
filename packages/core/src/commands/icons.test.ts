/* Icons a document carries: giving nodes one, keeping each glyph once,
   taking unused ones out, and bringing them along with copied nodes. */
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../model/constants';
import type { DiagramDoc, DocIcon } from '../model/types';
import { type DocIconContent, docIconName, setDocIcon } from './icons';
import { collectElements, paste } from './insert';
import { styleSelection } from './style';
import { doc, pure, undoable } from './test-commands';

const BOX: DocIconContent = {
  viewBox: [0, 0, 24, 24],
  paths: [{ d: 'M2 2h20v20H2z', paint: 'fill', color: '#ff0000' }],
};
const RING: DocIconContent = {
  viewBox: [0, 0, 24, 24],
  paths: [{ d: 'M12 2a10 10 0 1 0 .1 0z', paint: 'stroke', strokeWidth: 2 }],
};

const THREE = doc({
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c', locked: true }],
});

function icons(d: DiagramDoc): DocIcon[] {
  return d.icons ?? [];
}

describe('setDocIcon', () => {
  it('keeps the glyph in the document and names it on the nodes', () => {
    const r = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    expect(icons(r.doc)).toHaveLength(1);
    const [kept] = icons(r.doc);
    expect(kept).toMatchObject(BOX);
    expect(kept?.id).toMatch(/^[a-z0-9]+$/);
    expect(r.doc.nodes[0]?.icon).toBe(docIconName(kept?.id ?? ''));
    expect(r.doc.nodes[1]?.icon).toBeUndefined();
  });

  it('is one undo step', () => {
    undoable(THREE, setDocIcon, { icon: BOX }, ['a', 'b']);
  });

  it('keeps one glyph for every node that draws it', () => {
    const one = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    // The same glyph written with its fields in another order.
    const again: DocIconContent = {
      paths: [{ color: '#ff0000', paint: 'fill', d: 'M2 2h20v20H2z' }],
      viewBox: [0, 0, 24, 24],
    };
    const two = pure(one.doc, setDocIcon, { ids: ['b'], icon: again });
    expect(icons(two.doc)).toHaveLength(1);
    expect(two.doc.nodes[1]?.icon).toBe(two.doc.nodes[0]?.icon);
    // Only the node changed: the list of icons is the one it was.
    expect(two.ops).toHaveLength(1);
  });

  it('names a glyph by its content, the same in any document', () => {
    const here = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    const there = pure(doc({ nodes: [{ id: 'z' }] }), setDocIcon, {
      ids: ['z'],
      icon: BOX,
    });
    expect(icons(here.doc)[0]?.id).toBe(icons(there.doc)[0]?.id);
    const other = pure(THREE, setDocIcon, { ids: ['a'], icon: RING });
    expect(icons(other.doc)[0]?.id).not.toBe(icons(here.doc)[0]?.id);
  });

  it('keeps a glyph that keeps its colours apart from one that does not', () => {
    const plain = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    const both = pure(plain.doc, setDocIcon, {
      ids: ['b'],
      icon: { ...BOX, colors: 'keep' },
    });
    expect(icons(both.doc).map(i => i.colors)).toEqual([undefined, 'keep']);
    expect(both.doc.nodes[0]?.icon).not.toBe(both.doc.nodes[1]?.icon);
  });

  it('takes out the icons no node draws any more', () => {
    const one = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    const next = pure(one.doc, setDocIcon, { ids: ['a'], icon: RING });
    expect(icons(next.doc)).toHaveLength(1);
    expect(icons(next.doc)[0]).toMatchObject(RING);
    // An icon given up for a set's is taken out the next time one is kept.
    const named = pure(next.doc, styleSelection, {
      ids: ['a'],
      style: { icon: 'server' },
    });
    expect(icons(named.doc)).toHaveLength(1);
    const last = pure(named.doc, setDocIcon, { ids: ['b'], icon: BOX });
    expect(icons(last.doc)).toHaveLength(1);
    expect(icons(last.doc)[0]).toMatchObject(BOX);
  });

  it('leaves the document without the field once no icon is kept', () => {
    const one = pure(THREE, setDocIcon, { ids: ['a'], icon: BOX });
    const cleared = pure(one.doc, styleSelection, {
      ids: ['a'],
      style: { icon: null },
    });
    // Nothing draws it, and nothing reached means nothing changes.
    expect(pure(cleared.doc, setDocIcon, { ids: [], icon: RING }).ops).toEqual(
      []
    );
  });

  it('leaves locked nodes as they are and changes nothing for no node', () => {
    expect(pure(THREE, setDocIcon, { ids: ['c'], icon: BOX }).ops).toEqual([]);
    expect(pure(THREE, setDocIcon, { ids: ['nope'], icon: BOX }).ops).toEqual(
      []
    );
    const forced = pure(
      THREE,
      setDocIcon,
      { ids: ['c'], icon: BOX },
      { ignorePolicy: true }
    );
    expect(forced.doc.nodes[2]?.icon).toMatch(/^doc:/);
  });

  it('reaches the nodes of a group that is not drawn', () => {
    const grouped = doc({
      nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
      groups: [{ id: 'g', frame: false }],
    });
    const r = pure(grouped, setDocIcon, { ids: ['g'], icon: BOX });
    expect(r.doc.nodes.map(n => n.icon !== undefined)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('refuses to carry more icons than a document may', () => {
    const many: DocIcon[] = [];
    const nodes: { id: string; icon: string }[] = [];
    for (let i = 0; i < LIMITS.docIcons; i++) {
      many.push({
        id: `i${i}`,
        viewBox: [0, 0, 24, 24],
        paths: [{ d: `M0 0h${i + 1}`, paint: 'stroke' }],
      });
      nodes.push({ id: `n${i}`, icon: `doc:i${i}` });
    }
    const full = doc({ nodes: [...nodes, { id: 'new' }], icons: many });
    expect(pure(full, setDocIcon, { ids: ['new'], icon: BOX }).ops).toEqual([]);
    // Replacing one that is in use makes room.
    const swapped = pure(full, setDocIcon, { ids: ['n0'], icon: BOX });
    expect(icons(swapped.doc)).toHaveLength(LIMITS.docIcons);
  });
});

describe('copying nodes with their icons', () => {
  const source = pure(
    pure(THREE, setDocIcon, { ids: ['a'], icon: BOX }).doc,
    setDocIcon,
    { ids: ['b'], icon: RING }
  ).doc;

  it('takes along only the icons the copied nodes draw', () => {
    const copied = collectElements(source, ['a']);
    expect(copied.icons).toHaveLength(1);
    expect(copied.icons?.[0]).toMatchObject(BOX);
    expect(collectElements(source, ['c']).icons).toBeUndefined();
  });

  it('adds them to a document that lacks them', () => {
    const target = doc({ nodes: [{ id: 'x' }] });
    const r = pure(target, paste, {
      elements: collectElements(source, ['a', 'b']),
      keepIds: true,
    });
    expect(icons(r.doc)).toEqual(icons(source));
    expect(r.doc.nodes.find(n => n.id === 'a')?.icon).toBe(
      source.nodes[0]?.icon
    );
  });

  it('keeps one glyph when the document already has it', () => {
    const r = pure(source, paste, { elements: collectElements(source, ['a']) });
    expect(icons(r.doc)).toEqual(icons(source));
    expect(r.doc.nodes.at(-1)?.icon).toBe(source.nodes[0]?.icon);
    undoable(source, paste, { elements: collectElements(source, ['a']) });
  });

  it('renames an icon whose id the document uses for another glyph', () => {
    const from = doc({
      nodes: [{ id: 'a', icon: 'doc:logo' }],
      icons: [{ id: 'logo', ...BOX }],
    });
    const to = doc({
      nodes: [{ id: 'x', icon: 'doc:logo' }],
      icons: [{ id: 'logo', ...RING }],
    });
    const r = pure(to, paste, {
      elements: collectElements(from, ['a']),
      keepIds: true,
    });
    expect(icons(r.doc)).toHaveLength(2);
    expect(icons(r.doc)[0]).toMatchObject({ id: 'logo', ...RING });
    const pasted = r.doc.nodes.find(n => n.id === 'a')?.icon;
    expect(pasted).not.toBe('doc:logo');
    expect(icons(r.doc)[1]?.id).toBe(pasted?.slice('doc:'.length));
    expect(icons(r.doc)[1]).toMatchObject(BOX);
    // A hand-written id is kept where it is free.
    const free = pure(doc({ nodes: [] }), paste, {
      elements: collectElements(from, ['a']),
      keepIds: true,
    });
    expect(icons(free.doc)).toEqual(icons(from));
  });

  it('uses the glyph a document already has under another id', () => {
    const from = doc({
      nodes: [{ id: 'a', icon: 'doc:mine' }],
      icons: [{ id: 'mine', ...BOX }],
    });
    const to = doc({
      nodes: [{ id: 'x', icon: 'doc:theirs' }],
      icons: [{ id: 'theirs', ...BOX }],
    });
    const r = pure(to, paste, {
      elements: collectElements(from, ['a']),
      keepIds: true,
    });
    expect(icons(r.doc)).toEqual(icons(to));
    expect(r.doc.nodes.find(n => n.id === 'a')?.icon).toBe('doc:theirs');
  });
});

describe('how an icon is drawn', () => {
  it('is a style change: its size, colour and place, each cleared by null', () => {
    const styled = pure(THREE, styleSelection, {
      ids: ['a', 'c'],
      style: { iconSize: 40, iconColor: 'rose', iconPlace: 'before' },
    });
    expect(styled.doc.nodes[0]?.style).toEqual({
      iconSize: 40,
      iconColor: 'rose',
      iconPlace: 'before',
    });
    // The locked node is left as it is.
    expect(styled.doc.nodes[2]?.style).toBeUndefined();
    const cleared = pure(styled.doc, styleSelection, {
      ids: ['a'],
      style: { iconSize: null, iconColor: null, iconPlace: null },
    });
    expect(cleared.doc.nodes[0]).toEqual({ id: 'a' });
    undoable(THREE, styleSelection, { style: { iconPlace: 'after' } }, ['a']);
  });
});
