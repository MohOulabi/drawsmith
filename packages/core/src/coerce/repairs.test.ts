import { describe, expect, it } from 'vitest';
import { MAX_ISSUES, validateDoc } from '../schema/validate';
import { COERCE_META_KEY, coerceDoc, nodesNeedingLayout } from './coerce';

/* One case per repair rule, with the exact notes it produces and the
   document it leads to. */

type Obj = Record<string, unknown>;

function run(input: unknown): { doc: Obj; notes: string[] } {
  const result = coerceDoc(input);
  const valid = validateDoc(result.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  return {
    doc: result.doc as unknown as Obj,
    notes: result.notes.map(n => `${n.path} | ${n.code} | ${n.message}`),
  };
}

/** A valid document with two nodes and whatever `extra` adds. */
function doc(extra: Obj = {}): Obj {
  return { version: 1, nodes: [{ id: 'a' }, { id: 'b' }], edges: [], ...extra };
}

describe('version', () => {
  it('a missing version is version 1 in authoring form', () => {
    const r = run({ nodes: [], edges: [] });
    expect(r.doc).toEqual({ version: 1, nodes: [], edges: [] });
    expect(Object.keys(r.doc)[0]).toBe('version');
    expect(r.notes).toMatchInlineSnapshot(`
      [
        "version | added-version | No version: read as a version 1 document and wrote version 1.",
      ]
    `);
  });

  it('the string "1" is version 1', () => {
    expect(run(doc({ version: '1' })).notes).toMatchInlineSnapshot(`
      [
        "version | converted | Read the string "1" as version 1.",
      ]
    `);
  });

  it('another version is read as version 1 and kept under meta', () => {
    const r = run(doc({ version: 2, meta: { acme: 1 } }));
    expect(r.doc.version).toBe(1);
    expect(r.doc.meta).toEqual({ acme: 1, [COERCE_META_KEY]: { version: 2 } });
    expect(r.notes).toMatchInlineSnapshot(`
      [
        "version | unsupported-version | Version 2 is not one this release reads. Read it as version 1 as far as it goes; the original value is kept under meta.",
      ]
    `);
  });
});

describe('the document and its lists', () => {
  it('input that is not a document gives an empty one', () => {
    for (const input of [null, [], 'graph TD', 3, undefined]) {
      const r = run(input);
      expect(r.doc).toEqual({ version: 1, nodes: [], edges: [] });
      expect(r.notes).toHaveLength(1);
    }
    expect(run('graph TD').notes).toMatchInlineSnapshot(`
      [
        " | invalid-input | Expected a document object, got "graph TD"; returned an empty document.",
      ]
    `);
  });

  it('missing nodes and edges are added', () => {
    expect(run({ version: 1 })).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [],
          "version": 1,
        },
        "notes": [
          "nodes | added-field | Missing "nodes"; wrote [].",
          "edges | added-field | Missing "edges"; wrote [].",
        ],
      }
    `);
  });

  it('a list of the wrong type is replaced, or left out for groups', () => {
    expect(
      run({ version: 1, nodes: 'a, b', edges: 3, groups: true })
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [],
          "version": 1,
        },
        "notes": [
          "nodes | dropped-value | Expected a list, got "a, b". Wrote [].",
          "groups | dropped-value | Expected a list, got true. Left out.",
          "edges | dropped-value | Expected a list, got 3. Wrote [].",
        ],
      }
    `);
  });

  it('lists written as objects keyed by id', () => {
    expect(
      run({
        version: 1,
        nodes: { a: { label: 'A' }, b: 'B', c: { id: 'own' } },
        edges: { e1: 'a -> b', e2: { from: 'b', to: 'own' } },
        groups: { g: { label: 'G' } },
      })
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "a",
              "id": "e1",
              "to": "b",
            },
            {
              "from": "b",
              "id": "e2",
              "to": "own",
            },
          ],
          "groups": [
            {
              "id": "g",
              "label": "G",
            },
          ],
          "nodes": [
            {
              "id": "a",
              "label": "A",
            },
            {
              "id": "b",
              "label": "B",
            },
            {
              "id": "own",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes | converted | Read "nodes" as a list keyed by id.",
          "groups | converted | Read "groups" as a list keyed by id.",
          "edges | converted | Read "edges" as a list keyed by id.",
          "edges.e1 | converted | Read "a -> b" as an edge.",
        ],
      }
    `);
  });

  it('entries that are not elements are left out', () => {
    expect(
      run(doc({ nodes: [{ id: 'a' }, 'b', null, [1]], groups: [7] }))
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [],
          "nodes": [
            {
              "id": "a",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[1] | dropped-element | Expected a node, got "b". Left out.",
          "nodes[2] | dropped-element | Expected a node, got null. Left out.",
          "nodes[3] | dropped-element | Expected a node, got an array. Left out.",
          "groups[0] | dropped-element | Expected a group, got 7. Left out.",
        ],
      }
    `);
  });

  it('links is read as edges', () => {
    expect(
      run({ version: 1, nodes: [{ id: 'a' }], links: [['a', 'a']] })
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "a",
              "id": "e1",
              "to": "a",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
          ],
          "version": 1,
        },
        "notes": [
          "links | converted | Read "links" as "edges".",
          "edges[0] | converted | Read the pair as an edge [from, to].",
          "edges[0].id | minted-id | No usable id; minted "e1".",
        ],
      }
    `);
  });
});

describe('model mistakes that are read as meant', () => {
  it('edges as strings and pairs, source and target', () => {
    expect(
      run(
        doc({
          edges: [
            'a -> b',
            'a-->b',
            'a → b',
            ['b', 'a'],
            { source: 'a', target: 'b' },
            'a -> b -> a',
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "a",
              "id": "e1",
              "to": "b",
            },
            {
              "from": "a",
              "id": "e2",
              "to": "b",
            },
            {
              "from": "a",
              "id": "e3",
              "to": "b",
            },
            {
              "from": "b",
              "id": "e4",
              "to": "a",
            },
            {
              "from": "a",
              "id": "e5",
              "to": "b",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "edges[0] | converted | Read "a -> b" as an edge.",
          "edges[1] | converted | Read "a-->b" as an edge.",
          "edges[2] | converted | Read "a → b" as an edge.",
          "edges[3] | converted | Read the pair as an edge [from, to].",
          "edges[4].source | converted | Read "source" as "from".",
          "edges[4].target | converted | Read "target" as "to".",
          "edges[5] | dropped-element | Expected an edge: an object, "from -> to" or [from, to], got "a -> b -> a". Left out.",
          "edges[0].id | minted-id | No usable id; minted "e1".",
          "edges[1].id | minted-id | No usable id; minted "e2".",
          "edges[2].id | minted-id | No usable id; minted "e3".",
          "edges[3].id | minted-id | No usable id; minted "e4".",
          "edges[4].id | minted-id | No usable id; minted "e5".",
        ],
      }
    `);
  });

  it('text and title for label', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 'a', text: 'A' },
            { id: 'b', title: 'B', label: 'kept' },
          ],
          groups: [{ id: 'g', title: 'G' }],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [
            {
              "id": "g",
              "label": "G",
            },
          ],
          "nodes": [
            {
              "id": "a",
              "label": "A",
            },
            {
              "id": "b",
              "label": "kept",
              "meta": {
                "$drawsmith": {
                  "title": "B",
                },
              },
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].text | converted | Read "text" as "label".",
          "nodes[1].title | kept-unknown-field | "title" is not a field this release knows; kept under meta.",
          "groups[0].title | converted | Read "title" as "label".",
        ],
      }
    `);
  });

  it('style fields written on the element', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 'a', color: 'teal', style: { fill: '#fff' } },
            { id: 'b', fontSize: 12, style: { fontSize: 14 } },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [
            {
              "id": "a",
              "style": {
                "color": "teal",
                "fill": "#fff",
              },
            },
            {
              "id": "b",
              "meta": {
                "$drawsmith": {
                  "fontSize": 12,
                },
              },
              "style": {
                "fontSize": 14,
              },
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].color | converted | Moved "color" into style.",
          "nodes[1].fontSize | kept-unknown-field | "fontSize" is not a field this release knows; kept under meta.",
        ],
      }
    `);
  });

  it('numbers and booleans written as strings, numbers as text', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 1, label: 42, x: '10', y: ' -2.5e1 ', hidden: 'true' },
            { id: 'b', compartments: ['+id', 7] },
          ],
          edges: [{ from: 1, to: 'b', waypoints: [[1, 2]] }],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "1",
              "id": "e1",
              "to": "b",
              "waypoints": [
                {
                  "x": 1,
                  "y": 2,
                },
              ],
            },
          ],
          "nodes": [
            {
              "hidden": true,
              "id": "1",
              "label": "42",
              "x": 10,
              "y": -25,
            },
            {
              "compartments": [
                [
                  "+id",
                  "7",
                ],
              ],
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].id | converted | Read the number 1 as the id "1".",
          "nodes[0].label | converted | Read the number 42 as text.",
          "nodes[0].x | converted | Read the string "10" as a number.",
          "nodes[0].y | converted | Read the string " -2.5e1 " as a number.",
          "nodes[0].hidden | converted | Read the string "true" as a boolean.",
          "nodes[1].compartments | converted | Read a list of rows as one compartment.",
          "nodes[1].compartments[0][1] | converted | Read the number 7 as text.",
          "edges[0].from | converted | Read the number 1 as the id "1".",
          "edges[0].waypoints[0] | converted | Read the pair as {x, y}.",
          "edges[0].id | minted-id | No usable id; minted "e1".",
        ],
      }
    `);
  });

  it('common aliases in closed lists', () => {
    expect(
      run(
        doc({
          direction: 'TD',
          nodes: [
            { id: 'a', style: { fontWeight: 'bold', padding: { top: 4 } } },
            { id: 'b' },
          ],
          edges: [{ from: 'a', to: 'b', routing: 'bezier' }],
        })
      ).notes
    ).toMatchInlineSnapshot(`
      [
        "direction | converted | Read "TD" as "TB".",
        "nodes[0].style.fontWeight | converted | Read "bold" as 700.",
        "nodes[0].style.padding.top | converted | Read "top" as "t".",
        "edges[0].routing | converted | Read "bezier" as "curved".",
        "edges[0].id | minted-id | No usable id; minted "e1".",
      ]
    `);
  });
});

describe('unknown fields and values are kept under meta', () => {
  it('on the document, a node, an edge and a group', () => {
    const r = run(
      doc({
        theme: 'dark',
        meta: { acme: { id: 7 } },
        nodes: [
          { id: 'a', shape: 'blob', owner: { team: 'x' } },
          { id: 'b', style: { color: 'orange', bevel: 2, padding: { z: 1 } } },
        ],
        edges: [{ from: 'a', to: 'b', toHead: 'arrow', weight: 3 }],
        groups: [{ id: 'g', kind: 'zone' }],
      })
    );
    expect(r).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "a",
              "id": "e1",
              "meta": {
                "$drawsmith": {
                  "toHead": "arrow",
                  "weight": 3,
                },
              },
              "to": "b",
            },
          ],
          "groups": [
            {
              "id": "g",
              "meta": {
                "$drawsmith": {
                  "kind": "zone",
                },
              },
            },
          ],
          "meta": {
            "$drawsmith": {
              "theme": "dark",
            },
            "acme": {
              "id": 7,
            },
          },
          "nodes": [
            {
              "id": "a",
              "meta": {
                "$drawsmith": {
                  "owner": {
                    "team": "x",
                  },
                  "shape": "blob",
                },
              },
            },
            {
              "id": "b",
              "meta": {
                "$drawsmith": {
                  "style": {
                    "bevel": 2,
                    "color": "orange",
                    "padding": {
                      "z": 1,
                    },
                  },
                },
              },
              "style": {
                "padding": {},
              },
            },
          ],
          "version": 1,
        },
        "notes": [
          "theme | kept-unknown-field | "theme" is not a field this release knows; kept under meta.",
          "nodes[0].shape | kept-unknown-value | "blob" is not a value this release knows; kept under meta, and the default applies.",
          "nodes[0].owner | kept-unknown-field | "owner" is not a field this release knows; kept under meta.",
          "nodes[1].style.color | kept-unknown-value | "orange" is not a value this release knows; kept under meta, and the default applies.",
          "nodes[1].style.bevel | kept-unknown-field | "bevel" is not a field this release knows; kept under meta.",
          "nodes[1].style.padding.z | kept-unknown-field | "z" is not a field this release knows; kept under meta.",
          "groups[0].kind | kept-unknown-field | "kind" is not a field this release knows; kept under meta.",
          "edges[0].toHead | kept-unknown-value | "arrow" is not a value this release knows; kept under meta, and the default applies.",
          "edges[0].weight | kept-unknown-field | "weight" is not a field this release knows; kept under meta.",
          "edges[0].id | minted-id | No usable id; minted "e1".",
        ],
      }
    `);
  });

  it('merges into what an earlier coercion kept', () => {
    const r = run(
      doc({
        nodes: [
          {
            id: 'a',
            meta: { [COERCE_META_KEY]: { style: { bevel: 1 } } },
            style: { glow: true },
          },
          { id: 'b', meta: { [COERCE_META_KEY]: 'host value' }, wat: 1 },
        ],
      })
    );
    expect(r).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [
            {
              "id": "a",
              "meta": {
                "$drawsmith": {
                  "style": {
                    "bevel": 1,
                    "glow": true,
                  },
                },
              },
              "style": {},
            },
            {
              "id": "b",
              "meta": {
                "$drawsmith": "host value",
              },
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].style.glow | kept-unknown-field | "glow" is not a field this release knows; kept under meta.",
          "nodes[1].wat | kept-unknown-field | "wat" is not a field this release knows; kept under meta.",
          "nodes[1].meta.$drawsmith | dropped-value | meta.$drawsmith is reserved for values this release cannot read, but holds "host value"; those values could not be kept.",
        ],
      }
    `);
  });
});

describe('values that cannot be used', () => {
  it('wrong types, forms and ranges', () => {
    expect(
      run(
        doc({
          background: 'url(x)',
          nodes: [
            {
              id: 'a',
              label: {},
              w: 0,
              h: 1e12,
              icon: 'no spaces',
              link: 'javascript:alert(1)',
              createAt: 1.5,
              style: { font: 'a;b', strokeWidth: -1 },
            },
            { id: 'b', style: 'bold' },
          ],
          edges: [
            {
              from: 'a',
              to: 'b',
              fromPort: 'auto',
              toPort: 'a b',
              waypoints: [{ x: 1 }, 'p'],
            },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "a",
              "id": "e1",
              "to": "b",
              "waypoints": [],
            },
          ],
          "meta": {
            "$drawsmith": {
              "background": "url(x)",
            },
          },
          "nodes": [
            {
              "id": "a",
              "style": {},
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "background | kept-unknown-value | "url(x)" is not a value this release knows; kept under meta, and the default applies.",
          "nodes[0].label | dropped-value | Expected text, got an object. Left out.",
          "nodes[0].w | dropped-value | 0 is below the exclusive minimum 0. Left out.",
          "nodes[0].h | dropped-value | 1000000000000 is above the maximum 1000000. Left out.",
          "nodes[0].icon | dropped-value | "no spaces" is not in the allowed form. Left out.",
          "nodes[0].link | dropped-value | "javascript:alert(1)" is not in the allowed form. Left out.",
          "nodes[0].createAt | dropped-value | Expected a whole number, got 1.5. Left out.",
          "nodes[0].style.font | dropped-value | "a;b" is not in the allowed form. Left out.",
          "nodes[0].style.strokeWidth | dropped-value | -1 is below the minimum 0. Left out.",
          "nodes[1].style | dropped-value | Expected an object, got "bold". Left out.",
          "edges[0].fromPort | dropped-value | A port of "auto" means the router picks. Left out.",
          "edges[0].toPort | dropped-value | "a b" is not a side or a port name; the router picks. Left out.",
          "edges[0].waypoints[0] | dropped-value | It needs x and y. Left out.",
          "edges[0].waypoints[1] | dropped-value | Expected an object, got "p". Left out.",
          "edges[0].id | minted-id | No usable id; minted "e1".",
        ],
      }
    `);
  });

  it('over-long text is cut, without splitting a surrogate pair', () => {
    const label = `${'x'.repeat(9_999)}😀`;
    const r = run(doc({ nodes: [{ id: 'a', label }, { id: 'b' }] }));
    expect((r.doc.nodes as Obj[])[0]?.label).toBe('x'.repeat(9_999));
    expect(r.notes).toMatchInlineSnapshot(`
      [
        "nodes[0].label | truncated | Text of 10001 characters cut to 10000.",
      ]
    `);
  });

  it('positions: both or neither', () => {
    const r = run(
      doc({
        nodes: [
          { id: 'a', x: 5 },
          { id: 'b', x: Number.NaN, y: 3 },
          { id: 'c', x: 1, y: 2e7 },
          { id: 'd', x: 1, y: 2 },
        ],
      })
    );
    expect(nodesNeedingLayout(r.doc as never)).toEqual(['a', 'b', 'c']);
    expect(r.notes).toMatchInlineSnapshot(`
      [
        "nodes[0].x | dropped-position | x and y come together; with only one, both are left out and layout places the node.",
        "nodes[1].x | dropped-value | NaN is not a usable number. Left out.",
        "nodes[1].y | dropped-position | x and y come together; with only one, both are left out and layout places the node.",
        "nodes[2].y | dropped-value | 20000000 is above the maximum 10000000. Left out.",
        "nodes[2].x | dropped-position | x and y come together; with only one, both are left out and layout places the node.",
      ]
    `);
  });

  it('group bounds: all four or none', () => {
    expect(
      run(doc({ groups: [{ id: 'g', x: 1, y: 2, w: 3 }] }))
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [
            {
              "id": "g",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "groups[0] | dropped-bounds | Bounds need x, y, w and h together; only x, y, w given, so the frame fits its members.",
        ],
      }
    `);
  });

  it('message ranges and branches', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 'a', messageRange: { from: 3, to: 1 } },
            {
              id: 'b',
              messageRange: { from: 1 },
              branches: [{ at: 2 }, { label: 'no at' }],
            },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [
            {
              "id": "a",
            },
            {
              "branches": [
                {
                  "at": 2,
                  "label": "",
                },
              ],
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].messageRange | dropped-range | A message range needs from and to, and must not end before it starts. Left out.",
          "nodes[1].messageRange | dropped-range | A message range needs from and to, and must not end before it starts. Left out.",
          "nodes[1].branches[0] | added-field | A branch needs a label; wrote "".",
          "nodes[1].branches[1] | dropped-value | It needs at. Left out.",
        ],
      }
    `);
  });
});

describe('references', () => {
  it('an edge whose end names nothing is left out', () => {
    expect(
      run(
        doc({
          edges: [
            { id: 'e1', from: 'a', to: 'nope' },
            { id: 'e2', from: 'a' },
            { id: 'e3', from: 'a', to: 'e1' },
            { id: 'e4', from: 'b', to: 'a' },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [
            {
              "from": "b",
              "id": "e4",
              "to": "a",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "edges[0].to | dropped-edge | No node or group has the id "nope". Left out the edge.",
          "edges[1].to | dropped-edge | The edge has no usable "to". Left out the edge.",
          "edges[2].to | dropped-edge | No node or group has the id "e1". Left out the edge.",
        ],
      }
    `);
  });

  it('groups and lifelines that name nothing suitable', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 'a', group: 'nope', lifeline: 'b' },
            { id: 'b', group: 'a' },
            { id: 'life', shape: 'lifeline' },
            { id: 'bar', lifeline: 'life', group: 'g' },
          ],
          groups: [{ id: 'g', group: 'b' }],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [
            {
              "id": "g",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
            {
              "id": "life",
              "shape": "lifeline",
            },
            {
              "group": "g",
              "id": "bar",
              "lifeline": "life",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[0].group | dropped-reference | No group has the id "nope". Left out.",
          "nodes[0].lifeline | dropped-reference | No lifeline node has the id "b". Left out.",
          "nodes[1].group | dropped-reference | No group has the id "a". Left out.",
          "groups[0].group | dropped-reference | No group has the id "b". Left out.",
        ],
      }
    `);
  });

  it('note lifelines that name nothing suitable, and an unknown side', () => {
    expect(
      run(
        doc({
          nodes: [
            { id: 'a', shape: 'lifeline' },
            { id: 'b', shape: 'lifeline' },
            { id: 'plain' },
            { id: 'n1', shape: 'note', lifeline: 'a', lifelineTo: 'b' },
            { id: 'n2', shape: 'note', lifeline: 'a', lifelineTo: 'plain' },
            { id: 'n3', shape: 'note', lifeline: 'a', lifelineTo: 'gone' },
            { id: 'n4', shape: 'note', lifeline: 'a', noteSide: 'over' },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [
            {
              "id": "a",
              "shape": "lifeline",
            },
            {
              "id": "b",
              "shape": "lifeline",
            },
            {
              "id": "plain",
            },
            {
              "id": "n1",
              "lifeline": "a",
              "lifelineTo": "b",
              "shape": "note",
            },
            {
              "id": "n2",
              "lifeline": "a",
              "shape": "note",
            },
            {
              "id": "n3",
              "lifeline": "a",
              "shape": "note",
            },
            {
              "id": "n4",
              "lifeline": "a",
              "meta": {
                "$drawsmith": {
                  "noteSide": "over",
                },
              },
              "shape": "note",
            },
          ],
          "version": 1,
        },
        "notes": [
          "nodes[6].noteSide | kept-unknown-value | "over" is not a value this release knows; kept under meta, and the default applies.",
          "nodes[4].lifelineTo | dropped-reference | No lifeline node has the id "plain". Left out.",
          "nodes[5].lifelineTo | dropped-reference | No lifeline node has the id "gone". Left out.",
        ],
      }
    `);
  });

  it('a group that names its enclosing group with parent', () => {
    expect(
      run(
        doc({
          groups: [
            { id: 'outer' },
            { id: 'inner', parent: 'outer' },
            { id: 'both', group: 'outer', parent: 'inner' },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [
            {
              "id": "outer",
            },
            {
              "group": "outer",
              "id": "inner",
            },
            {
              "group": "outer",
              "id": "both",
              "meta": {
                "$drawsmith": {
                  "parent": "inner",
                },
              },
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "groups[1].parent | converted | Read "parent" as "group".",
          "groups[2].parent | kept-unknown-field | "parent" is not a field this release knows; kept under meta.",
        ],
      }
    `);
  });

  it('group nesting loops are broken at the last group in the loop', () => {
    expect(
      run(
        doc({
          groups: [
            { id: 'self', group: 'self' },
            { id: 'x', group: 'z' },
            { id: 'y', group: 'x' },
            { id: 'z', group: 'y' },
            { id: 'w', group: 'z' },
          ],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "groups": [
            {
              "id": "self",
            },
            {
              "group": "z",
              "id": "x",
            },
            {
              "group": "x",
              "id": "y",
            },
            {
              "id": "z",
            },
            {
              "group": "z",
              "id": "w",
            },
          ],
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "groups[0].group | broke-group-cycle | Groups nest in a loop ("self" -> "self"); left out the group "self" nests in.",
          "groups[3].group | broke-group-cycle | Groups nest in a loop ("x" -> "z" -> "y" -> "x"); left out the group "z" nests in.",
        ],
      }
    `);
  });
});

describe('meta and prototype keys', () => {
  it('meta is copied as plain JSON', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 40; i++) deep = [deep];
    const loop: Obj = {};
    loop.self = loop;
    expect(
      run(
        doc({
          meta: {
            n: Number.NaN,
            list: [Number.POSITIVE_INFINITY, () => 1],
            when: new Date(0),
            deep,
            loop,
          },
          nodes: [{ id: 'a', meta: 'not an object' }, { id: 'b' }],
        })
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "meta": {
            "deep": [
              [
                [
                  [
                    [
                      [
                        [
                          [
                            [
                              [
                                [
                                  [
                                    [
                                      [
                                        [
                                          [
                                            [
                                              [
                                                [
                                                  [
                                                    [
                                                      [
                                                        [
                                                          [
                                                            [
                                                              [
                                                                [
                                                                  [
                                                                    [
                                                                      [
                                                                        [
                                                                          null,
                                                                        ],
                                                                      ],
                                                                    ],
                                                                  ],
                                                                ],
                                                              ],
                                                            ],
                                                          ],
                                                        ],
                                                      ],
                                                    ],
                                                  ],
                                                ],
                                              ],
                                            ],
                                          ],
                                        ],
                                      ],
                                    ],
                                  ],
                                ],
                              ],
                            ],
                          ],
                        ],
                      ],
                    ],
                  ],
                ],
              ],
            ],
            "list": [
              null,
              null,
            ],
            "loop": {},
            "n": null,
          },
          "nodes": [
            {
              "id": "a",
            },
            {
              "id": "b",
            },
          ],
          "version": 1,
        },
        "notes": [
          "meta.n | repaired-meta | NaN is not JSON; wrote null.",
          "meta.list[0] | repaired-meta | Infinity is not JSON; wrote null.",
          "meta.list[1] | repaired-meta | A function is not JSON; left out.",
          "meta.when | repaired-meta | Only plain objects and arrays are JSON; left out.",
          "meta.deep[0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0][0] | repaired-meta | Meta may nest at most 32 levels deep; left out.",
          "meta.loop.self | repaired-meta | The value refers back to itself; left out.",
          "nodes[0].meta | dropped-value | Expected an object for meta, got "not an object". Left out.",
        ],
      }
    `);
  });

  it('__proto__ keys are left out everywhere', () => {
    expect(
      run(
        JSON.parse(
          '{"__proto__":{"p":1},"version":1,"nodes":[{"id":"a","__proto__":1,"style":{"__proto__":1},"meta":{"x":{"__proto__":1}}}],"edges":[]}'
        )
      )
    ).toMatchInlineSnapshot(`
      {
        "doc": {
          "edges": [],
          "nodes": [
            {
              "id": "a",
              "meta": {
                "x": {},
              },
              "style": {},
            },
          ],
          "version": 1,
        },
        "notes": [
          "__proto__ | dropped-forbidden-key | Left out.",
          "nodes[0].__proto__ | dropped-forbidden-key | Left out.",
          "nodes[0].style.__proto__ | dropped-forbidden-key | Left out.",
          "nodes[0].meta.x.__proto__ | dropped-forbidden-key | Left out.",
        ],
      }
    `);
    expect(({} as Obj).p).toBeUndefined();
  });

  it('notes are capped like issues', () => {
    const r = coerceDoc({
      version: 1,
      nodes: Array.from({ length: 300 }, () => ({})),
      edges: [],
    });
    expect(r.notes).toHaveLength(MAX_ISSUES + 1);
    expect(r.notes.at(-1)).toMatchInlineSnapshot(`
      {
        "code": "too-many-notes",
        "message": "100 more notes not shown.",
        "path": "",
        "severity": "warning",
      }
    `);
  });
});

describe('what is kept as given', () => {
  it('hidden, locked, explicit heads and dashes, explicit defaults', () => {
    const input = doc({
      kind: 'mindmap',
      nodes: [
        { id: 'a', shape: 'rect', hidden: true, locked: false },
        { id: 'b', shape: 'lifeline', hidden: false },
      ],
      edges: [
        {
          id: 'm',
          from: 'b',
          to: 'b',
          variant: 'message',
          messageType: 'return',
          toHead: 'solid',
          dash: false,
          hidden: true,
          locked: true,
        },
        { id: 'f', from: 'a', to: 'b', fromPort: 'top', toPort: 'out2' },
      ],
      groups: [{ id: 'g', frame: true, collapsed: false, hidden: true }],
    });
    const r = run(input);
    expect(r.notes).toEqual([]);
    expect(r.doc).toEqual(input);
    // No routing is written, whatever the kind.
    expect((r.doc.edges as Obj[]).some(e => 'routing' in e)).toBe(false);
  });
});
