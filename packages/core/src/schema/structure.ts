/**
 * The second pass of `validateDoc`: rules that need the whole document. It
 * reads the input defensively (it runs even when the first pass failed), skips
 * anything that is not shaped well enough to check, and never throws on JSON
 * input.
 *
 * - ids are unique across nodes, groups and edges;
 * - every edge end names a node or a group;
 * - a node's or a group's `group` names a group, and a node's
 *   `lifeline` and `lifelineTo` name lifeline nodes;
 * - group nesting has no cycles;
 * - a node's `x` and `y` come together, and a group's bounds come all four
 *   together;
 * - a message range does not end before it starts;
 * - no object has an own `__proto__` key.
 */

import { hasRunStyle, isNormalRuns, RUN_FIELDS, runsText } from '../model/runs';
import type { TextRun } from '../model/types';
import type { Issue } from './issues';
import { formatPath } from './issues';

type Kind = 'node' | 'group' | 'edge';
type Entry = { kind: Kind; index: number; value: Record<string, unknown> };
type Coll = 'nodes' | 'groups' | 'edges';

const COLLECTIONS: readonly [Coll, Kind][] = [
  ['nodes', 'node'],
  ['groups', 'group'],
  ['edges', 'edge'],
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function own(o: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(o, key) ? o[key] : undefined;
}

function at(coll: Coll, index: number, ...rest: string[]): string {
  return formatPath([coll, index, ...rest]);
}

const ARTICLE: Record<Kind, string> = {
  node: 'a node',
  group: 'a group',
  edge: 'an edge',
};

/**
 * Finds own `__proto__` keys, which `JSON.parse` creates and object schemas
 * do not see. `meta` values are skipped: `checkMeta` reports those. Documents
 * are shallow outside `meta`, so the walk stops at a fixed depth.
 */
function forbiddenKeys(input: unknown, issues: Issue[]): void {
  const stack: { value: unknown; path: PropertyKey[] }[] = [
    { value: input, path: [] },
  ];
  while (stack.length > 0) {
    const { value, path } = stack.pop() as (typeof stack)[number];
    if (typeof value !== 'object' || value === null || path.length > 6)
      continue;
    if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--)
        stack.push({ value: value[i], path: [...path, i] });
      continue;
    }
    const keys = Object.keys(value);
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i] as string;
      if (key === '__proto__')
        issues.push({
          path: formatPath([...path, key]),
          code: 'forbidden-key',
          message: 'The key "__proto__" is not allowed.',
        });
      else if (key !== 'meta')
        stack.push({
          value: (value as Record<string, unknown>)[key],
          path: [...path, key],
        });
    }
  }
}

/** The look fields of a run a node's or group's style says as well. */
const STYLE_SAYS = [
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
  'textColor',
  'font',
];

/** Each label's runs against their label and their one form (`runs.ts` in
 *  `model`, which coercion keeps them to). */
function checkRuns(
  el: Record<string, unknown>,
  kind: Kind,
  coll: Coll,
  index: number,
  issues: Issue[]
): void {
  for (const [field, runsField] of RUN_FIELDS) {
    const runs = own(el, runsField);
    if (
      !Array.isArray(runs) ||
      !runs.every(r => isRecord(r) && typeof r.text === 'string')
    )
      continue;
    const list = runs as TextRun[];
    const label = own(el, field);
    const problem =
      runsText(list) !== label
        ? `The runs must spell "${field}" exactly.`
        : !isNormalRuns(list)
          ? 'Neighbouring runs must look different, and no run may start on a mark or a joiner.'
          : !list.some(hasRunStyle)
            ? 'At least one run must look other than its element; leave the runs out instead.'
            : kind !== 'edge' &&
                list.length === 1 &&
                STYLE_SAYS.some(
                  k =>
                    own(list[0] as unknown as Record<string, unknown>, k) !==
                    undefined
                )
              ? 'A look over the whole label is said in style.'
              : undefined;
    if (problem)
      issues.push({
        path: at(coll, index, runsField),
        code: 'invalid-runs',
        message: problem,
      });
  }
}

/** Runs the structural checks and returns their issues. */
export function checkStructure(input: unknown): Issue[] {
  const issues: Issue[] = [];
  if (!isRecord(input)) return issues;
  forbiddenKeys(input, issues);

  const ids = new Map<string, Entry & { coll: Coll }>();
  const items: Record<Coll, Record<string, unknown>[]> = {
    nodes: [],
    groups: [],
    edges: [],
  };

  // Ids, in nodes, groups, edges order.
  for (const [coll, kind] of COLLECTIONS) {
    const list = own(input, coll);
    if (!Array.isArray(list)) continue;
    for (let index = 0; index < list.length; index++) {
      const value: unknown = list[index];
      if (!isRecord(value)) continue;
      items[coll][index] = value;
      const id = own(value, 'id');
      if (typeof id !== 'string' || id === '') continue;
      const first = ids.get(id);
      if (first) {
        issues.push({
          path: at(coll, index, 'id'),
          code: 'duplicate-id',
          message: `Id ${JSON.stringify(id)} is already used by ${ARTICLE[first.kind]} at ${at(first.coll, first.index)}. Ids are unique across nodes, groups and edges.`,
        });
      } else ids.set(id, { kind, index, value, coll });
    }
  }

  // The document's own icons are named apart from its elements.
  const icons = own(input, 'icons');
  if (Array.isArray(icons)) {
    const seen = new Map<string, number>();
    for (let index = 0; index < icons.length; index++) {
      const value: unknown = icons[index];
      const id = isRecord(value) ? own(value, 'id') : undefined;
      if (typeof id !== 'string') continue;
      const first = seen.get(id);
      if (first === undefined) seen.set(id, index);
      else
        issues.push({
          path: formatPath(['icons', index, 'id']),
          code: 'duplicate-id',
          message: `Icon id ${JSON.stringify(id)} is already used by the icon at ${formatPath(['icons', first])}.`,
        });
    }
  }

  // When a collection is not an array, what exists is unknown, so references
  // are not checked rather than all reported as dangling.
  const resolvable = COLLECTIONS.every(([coll]) => {
    const list = own(input, coll);
    return Array.isArray(list) || (coll === 'groups' && list === undefined);
  });

  function reference(
    path: string,
    target: unknown,
    allowed: readonly Kind[],
    what: string
  ): Entry | undefined {
    if (!resolvable || typeof target !== 'string' || target === '')
      return undefined;
    const entry = ids.get(target);
    if (!entry) {
      issues.push({
        path,
        code: 'unknown-reference',
        message: `No element has id ${JSON.stringify(target)}.`,
      });
      return undefined;
    }
    if (!allowed.includes(entry.kind)) {
      issues.push({
        path,
        code: 'wrong-reference',
        message: `${JSON.stringify(target)} is ${ARTICLE[entry.kind]}; ${what}.`,
      });
      return undefined;
    }
    return entry;
  }

  // Runs, element by element in nodes, groups, edges order.
  for (const [coll, kind] of COLLECTIONS)
    items[coll].forEach((el, index) => {
      if (el) checkRuns(el, kind, coll, index, issues);
    });

  // Nodes.
  items.nodes.forEach((node, index) => {
    if (!node) return;
    reference(
      at('nodes', index, 'group'),
      own(node, 'group'),
      ['group'],
      'a node belongs to a group'
    );
    for (const key of ['lifeline', 'lifelineTo']) {
      const host = reference(
        at('nodes', index, key),
        own(node, key),
        ['node'],
        `${key} must name a lifeline node`
      );
      if (host && own(host.value, 'shape') !== 'lifeline')
        issues.push({
          path: at('nodes', index, key),
          code: 'wrong-reference',
          message: `${JSON.stringify(own(node, key))} is not a lifeline (its shape is not "lifeline").`,
        });
    }
    const hasX = own(node, 'x') !== undefined;
    const hasY = own(node, 'y') !== undefined;
    if (hasX !== hasY)
      issues.push({
        path: at('nodes', index, hasX ? 'y' : 'x'),
        code: 'incomplete-position',
        message: 'x and y are set together or not at all.',
      });
    const range = own(node, 'messageRange');
    if (isRecord(range)) {
      const from = own(range, 'from');
      const to = own(range, 'to');
      if (typeof from === 'number' && typeof to === 'number' && to < from)
        issues.push({
          path: at('nodes', index, 'messageRange'),
          code: 'invalid-range',
          message: `The range ends (${to}) before it starts (${from}).`,
        });
    }
  });

  // Groups: references, bounds, then nesting cycles.
  const parentOf = new Map<string, string>();
  items.groups.forEach((group, index) => {
    if (!group) return;
    const parent = reference(
      at('groups', index, 'group'),
      own(group, 'group'),
      ['group'],
      'a group nests in a group'
    );
    const id = own(group, 'id');
    if (parent && typeof id === 'string' && ids.get(id)?.value === group)
      parentOf.set(id, own(group, 'group') as string);
    const bounds = ['x', 'y', 'w', 'h'].filter(
      k => own(group, k) !== undefined
    );
    if (bounds.length > 0 && bounds.length < 4)
      issues.push({
        path: at('groups', index),
        code: 'incomplete-bounds',
        message: `Bounds need x, y, w and h together; only ${bounds.join(', ')} given.`,
      });
  });
  const settled = new Set<string>();
  items.groups.forEach(group => {
    if (!group) return;
    const start = own(group, 'id');
    if (typeof start !== 'string' || settled.has(start)) return;
    const chain: string[] = [];
    const onChain = new Set<string>();
    let current: string | undefined = start;
    while (current !== undefined && !settled.has(current)) {
      if (onChain.has(current)) {
        const loop = chain.slice(chain.indexOf(current));
        // Report at the group whose `group` closes the loop.
        const closer = ids.get(chain[chain.length - 1] as string);
        issues.push({
          path: at('groups', closer?.index ?? 0, 'group'),
          code: 'group-cycle',
          message: `Groups nest in a loop: ${[...loop, current].map(g => JSON.stringify(g)).join(' -> ')}.`,
        });
        break;
      }
      onChain.add(current);
      chain.push(current);
      current = parentOf.get(current);
    }
    for (const g of chain) settled.add(g);
  });

  // Edges.
  items.edges.forEach((edge, index) => {
    if (!edge) return;
    for (const end of ['from', 'to'] as const)
      reference(
        at('edges', index, end),
        own(edge, end),
        ['node', 'group'],
        'an edge ends on a node or a group'
      );
  });

  return issues;
}
