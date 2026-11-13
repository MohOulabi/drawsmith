import { describe, expect, it } from 'vitest';
import {
  dropGroupBounds,
  findJsonError,
  jsonLocator,
  parsePath,
  writeNodePlaces,
} from './json-position';

describe('findJsonError', () => {
  it('accepts what JSON.parse accepts', () => {
    for (const text of [
      '{}',
      ' [1, -2.5e3, "a\\u00e9\\n", true, false, null, {"__proto__": 1}] ',
      '"x"',
      '{"a": {"a": 1}, "a": 2}',
    ]) {
      expect(() => JSON.parse(text)).not.toThrow();
      expect(findJsonError(text), text).toBeUndefined();
    }
  });

  it('gives the line and column of the first error', () => {
    expect(findJsonError('{\n  "a": 1,\n}')).toEqual({
      line: 3,
      column: 1,
      message: 'Expected a property name in double quotes, found "}".',
    });
    expect(findJsonError('{"a" 1}')).toMatchObject({ line: 1, column: 6 });
    expect(findJsonError('[1, 2')).toMatchObject({
      line: 1,
      column: 6,
      message: "Expected ',' or ']' in an array, found the end of the text.",
    });
    expect(findJsonError('{"a": 01}')).toMatchObject({ column: 8 });
    expect(findJsonError('{"a": "x\ty"}')).toMatchObject({ column: 9 });
    expect(findJsonError('{} x')).toMatchObject({ column: 4 });
    expect(findJsonError('')).toMatchObject({ line: 1, column: 1 });
  });
});

describe('parsePath', () => {
  it('reads the paths validateDoc writes', () => {
    expect(parsePath('nodes[3].style.color')).toEqual([
      'nodes',
      3,
      'style',
      'color',
    ]);
    expect(parsePath('meta["odd key"]["a\\"b"]')).toEqual([
      'meta',
      'odd key',
      'a"b',
    ]);
    expect(parsePath('')).toEqual([]);
    expect(parsePath('nodes[')).toBeUndefined();
  });
});

describe('jsonLocator', () => {
  const text =
    '{\n  "nodes": [\n    { "id": "a" },\n    { "id": "b", "style": { "color": 5 } }\n  ]\n}';
  const locate = jsonLocator(text);

  it('finds a key, an item and a nested value', () => {
    expect(locate('nodes')).toEqual({ line: 2, column: 3 });
    expect(locate('nodes[1]')).toEqual({ line: 4, column: 5 });
    expect(locate('nodes[1].style.color')).toEqual({ line: 4, column: 29 });
  });

  it('falls back to the deepest part that exists', () => {
    expect(locate('nodes[0].shape')).toEqual({ line: 3, column: 5 });
    expect(locate('edges[0].from')).toEqual({ line: 1, column: 1 });
  });

  it('gives nothing for text that is not JSON', () => {
    expect(jsonLocator('{')('nodes')).toBeUndefined();
  });
});

describe('writeNodePlaces', () => {
  it('adds positions on one line to a node written on one line', () => {
    const text =
      '{\n  "nodes": [\n    { "id": "a", "label": "A" },\n    { "id": "b" }\n  ]\n}\n';
    expect(
      writeNodePlaces(text, [
        { id: 'a', x: 10, y: -4 },
        { id: 'b', x: 0, y: 7 },
      ])
    ).toBe(
      '{\n  "nodes": [\n    { "id": "a", "label": "A", "x": 10, "y": -4 },\n    { "id": "b", "x": 0, "y": 7 }\n  ]\n}\n'
    );
  });

  it('adds positions a line each at the indentation of a spread-out node', () => {
    const text =
      '{\r\n  "nodes": [\r\n    {\r\n      "id": "a",\r\n      "label": "A"\r\n    }\r\n  ]\r\n}';
    expect(writeNodePlaces(text, [{ id: 'a', x: 1, y: 2 }])).toBe(
      '{\r\n  "nodes": [\r\n    {\r\n      "id": "a",\r\n      "label": "A",\r\n      "x": 1,\r\n      "y": 2\r\n    }\r\n  ]\r\n}'
    );
  });

  it('replaces positions where they stand and leaves the rest byte for byte', () => {
    const text = '{"nodes":[{"x":1.5,"id":"a","y":2},{"id":"b","x":3,"y":4}]}';
    expect(
      writeNodePlaces(text, [
        { id: 'a', x: 2, y: 2 },
        { id: 'b', x: 3, y: 4 },
      ])
    ).toBe('{"nodes":[{"x":2,"id":"a","y":2},{"id":"b","x":3,"y":4}]}');
    expect(writeNodePlaces(text, [{ id: 'b', x: 3, y: 4 }])).toBe(text);
    expect(
      writeNodePlaces('{"nodes":[{"id":"a"}]}', [{ id: 'z', x: 1, y: 1 }])
    ).toBe('{"nodes":[{"id":"a"}]}');
  });

  it('leaves a node without an id and text that is not a document', () => {
    expect(writeNodePlaces('{"nodes":[{}]}', [{ id: 'a', x: 1, y: 1 }])).toBe(
      '{"nodes":[{}]}'
    );
    expect(writeNodePlaces('[1]', [{ id: 'a', x: 1, y: 1 }])).toBe('[1]');
  });
});

describe('dropGroupBounds', () => {
  it('takes the bounds off the named groups with their separators', () => {
    const text =
      '{"groups":[{"id":"g","x":1,"y":2,"w":3,"h":4},{"x":1,"id":"h","label":"H","y":2,"w":3,"h":4},{"id":"k","x":1,"y":2,"w":3,"h":4}]}';
    expect(dropGroupBounds(text, new Set(['g', 'h']))).toBe(
      '{"groups":[{"id":"g"},{"id":"h","label":"H"},{"id":"k","x":1,"y":2,"w":3,"h":4}]}'
    );
  });

  it('keeps the layout of a spread-out group', () => {
    const text =
      '{\n  "groups": [\n    {\n      "id": "g",\n      "x": 0,\n      "y": 0,\n      "w": 200,\n      "h": 120,\n      "label": "G"\n    }\n  ]\n}\n';
    expect(dropGroupBounds(text, new Set(['g']))).toBe(
      '{\n  "groups": [\n    {\n      "id": "g",\n      "label": "G"\n    }\n  ]\n}\n'
    );
    const last =
      '{\n  "groups": [\n    {\n      "id": "g",\n      "x": 0,\n      "h": 120\n    }\n  ]\n}\n';
    expect(dropGroupBounds(last, new Set(['g']))).toBe(
      '{\n  "groups": [\n    {\n      "id": "g"\n    }\n  ]\n}\n'
    );
  });

  it('leaves text with nothing to take off as it is', () => {
    const text = '{"groups":[{"id":"g","label":"x"}]}';
    expect(dropGroupBounds(text, new Set(['g']))).toBe(text);
    expect(dropGroupBounds('{"nodes":[]}', new Set(['g']))).toBe(
      '{"nodes":[]}'
    );
    expect(dropGroupBounds('[1', new Set(['g']))).toBe('[1');
  });
});
