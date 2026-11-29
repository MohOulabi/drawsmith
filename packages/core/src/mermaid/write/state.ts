/**
 * A state document as a Mermaid state diagram.
 *
 * A start (an unlabelled circle) and an end (`final`) are `[*]` in the
 * scope of their group; choices, forks and joins are declared with their
 * `<<...>>`; composite states are `state X { }` blocks, nested as the groups
 * are. Each transition is written in the innermost scope that holds both
 * its ends, or in the scope of the `[*]` it touches, and the scopes are put
 * in the order of their first transition, so reading the text back names
 * every state in the order the document has them. A state is declared in
 * its own scope only when it needs to be: it has a description, it is a
 * pseudo-state, or the first transition that names it is written elsewhere.
 */
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../../model/types';
import {
  declarations,
  docFields,
  edgeFields,
  escapeText,
  groupFields,
  hasControl,
  Ids,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import { byClass } from './host-shapes';

/** The sizes and look the import gives pseudo-states: written as `[*]` or
 *  `<<...>>`, they need no warning. */
const START = 20;
const END = 24;
const CHOICE = 28;
const BAR = [72, 8];

const KEYWORDS =
  /^(state|note|end|direction|classdef|class|style|hide|scale|acctitle|accdescr)$/i;

function isStateId(id: string): boolean {
  return (
    id.length > 0 &&
    !KEYWORDS.test(id) &&
    !/[\s:{}"[\]<>;,]|--/.test(id) &&
    !hasControl(id)
  );
}

type Kind = 'start' | 'end' | 'choice' | 'bar' | 'note' | 'state';

function kindOf(n: DiagramNode): Kind {
  if (n.shape === 'initial') return 'start';
  // Documents read before the start had a shape of its own.
  if (n.shape === 'circle' && !n.label && !n.compartments) return 'start';
  if (n.shape === 'final') return 'end';
  if (n.shape === 'diamond') return 'choice';
  if (n.shape === 'bar') return 'bar';
  if (n.shape === 'note') return 'note';
  return 'state';
}

interface Item {
  key: number;
  /** Order among items with the same key. */
  seq: number;
  text?: string;
  /** A composite block. */
  scope?: Scope;
}

interface Scope {
  group?: DiagramGroup;
  items: Item[];
}

export function writeState(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  docFields(doc, notes);
  const nodes = doc.nodes;
  const groups = doc.groups ?? [];
  const byId = new Map(nodes.map(n => [n.id, n]));
  const groupById = new Map(groups.map(g => [g.id, g]));
  const ids = new Ids(notes, isStateId);
  const kinds = new Map(nodes.map(n => [n.id, kindOf(n)]));
  for (const x of [...nodes, ...groups])
    if (isStateId(x.id) && (kinds.get(x.id) ?? 'state') === 'state')
      ids.reserve(x.id);
  const name = (id: string): string => ids.get(id);

  // Scopes: the diagram, and each group, nested by `parent`.
  const scopes = new Map<string | undefined, Scope>([
    [undefined, { items: [] }],
  ]);
  for (const g of groups) scopes.set(g.id, { group: g, items: [] });
  const parentOf = (g: string | undefined): string | undefined => {
    const p = g !== undefined ? groupById.get(g)?.group : undefined;
    return p !== undefined && groupById.has(p) ? p : undefined;
  };
  const chain = (g: string | undefined): (string | undefined)[] => {
    const out: (string | undefined)[] = [g];
    const seen = new Set<string | undefined>([g]);
    for (
      let p = parentOf(g);
      p !== undefined && !seen.has(p);
      p = parentOf(p)
    ) {
      out.push(p);
      seen.add(p);
    }
    if (out[out.length - 1] !== undefined) out.push(undefined);
    return out;
  };
  const scopeOfNode = (id: string): string | undefined => {
    const g = byId.get(id)?.group;
    return g !== undefined && groupById.has(g) ? g : undefined;
  };
  /** Where an end of a transition is named from: a group from its parent. */
  const placeOf = (id: string): string | undefined =>
    groupById.has(id) ? parentOf(id) : scopeOfNode(id);
  const common = (a: string | undefined, b: string | undefined) => {
    const up = new Set(chain(a));
    return chain(b).find(x => up.has(x));
  };

  // One start and one end per scope; a second one in a scope merges.
  const seenPseudo = new Map<string, string>();
  for (const n of nodes) {
    const k = kinds.get(n.id) as Kind;
    if (k !== 'start' && k !== 'end') continue;
    const key = `${k} ${scopeOfNode(n.id) ?? ''}`;
    const first = seenPseudo.get(key);
    if (first !== undefined)
      notes.add(
        'not-reimported',
        `"${n.id}" is a second ${k} in its scope; Mermaid has one ${k} per scope (concurrent regions are not in the document), so it is read back as "${first}".`,
        n.id
      );
    else {
      seenPseudo.set(key, n.id);
      const scope = scopeOfNode(n.id);
      const minted = `${k}:${scope ?? ''}`;
      if (n.id !== minted)
        notes.renumbered('start and end states', n.id, minted);
    }
  }

  // Transitions and the lines tying notes to their state.
  const noteFor = new Map<string, string>();
  const transitions: { e: DiagramEdge; index: number }[] = [];
  doc.edges.forEach(e => {
    const from = kinds.get(e.from);
    if (from === 'note') {
      if (!noteFor.has(e.from) && (byId.has(e.to) || groupById.has(e.to)))
        noteFor.set(e.from, e.to);
      return;
    }
    const known = (id: string) => byId.has(id) || groupById.has(id);
    if (!known(e.from) || !known(e.to) || kinds.get(e.to) === 'note') {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two states; it was left out.`,
        e.id
      );
      return;
    }
    if (kinds.get(e.from) === 'end' || kinds.get(e.to) === 'start') {
      notes.add(
        'skipped',
        `Edge "${e.id}" leaves an end or enters a start; Mermaid's [*] cannot say that, so it was left out.`,
        e.id
      );
      return;
    }
    if (e.id !== `link:${transitions.length}`)
      notes.renumbered('transitions', e.id, `link:${transitions.length}`);
    transitions.push({ e, index: transitions.length });
  });

  let seq = 0;
  const push = (scope: string | undefined, item: Omit<Item, 'seq'>): void => {
    (scopes.get(scope) as Scope).items.push({ ...item, seq: seq++ });
  };
  const ref = (id: string): string => {
    const k = kinds.get(id);
    return k === 'start' || k === 'end' ? '[*]' : name(id);
  };
  const firstEdge = new Map<string, number>();
  const firstScope = new Map<string, string | undefined>();
  for (const { e, index } of transitions) {
    const pseudo = [e.from, e.to].find(id => {
      const k = kinds.get(id);
      return k === 'start' || k === 'end';
    });
    const scope =
      pseudo !== undefined
        ? scopeOfNode(pseudo)
        : common(placeOf(e.from), placeOf(e.to));
    edgeFields(e, notes);
    if (e.style !== undefined || e.routing !== undefined || e.hidden || e.dash)
      notes.dropped('A transition style, dash, routing or hiding', e.id);
    if (e.toHead !== undefined || e.fromHead !== undefined)
      notes.dropped('A transition arrowhead', e.id);
    for (const x of ['fromLabel', 'toLabel'] as const)
      if (e[x] !== undefined)
        notes.dropped('A label at a transition end', e.id);
    push(scope, {
      key: index,
      text: `${ref(e.from)} --> ${ref(e.to)}${e.label ? ` : ${escapeText(e.label)}` : ''}`,
    });
    for (const id of [e.from, e.to])
      if (!firstEdge.has(id)) {
        firstEdge.set(id, index);
        firstScope.set(id, scope);
      }
  }

  // Declarations, where a state needs one. A declaration names its state,
  // so it goes no later than the first naming of any state after it in the
  // document: read back, the states keep the document's order.
  const suffix = new Map<string, number>();
  let soonest = Number.POSITIVE_INFINITY;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i] as DiagramNode;
    const first = firstEdge.get(n.id);
    if (first !== undefined) soonest = Math.min(soonest, first - 0.5);
    suffix.set(n.id, soonest);
  }
  const across = doc.direction === 'LR' || doc.direction === 'RL';
  for (const n of nodes) {
    const k = kinds.get(n.id) as Kind;
    if (k === 'note') continue;
    const scope = scopeOfNode(n.id);
    if (n.group !== undefined && scope === undefined)
      notes.add(
        'skipped',
        `"${n.id}" names a group that is not in the document; it is written outside any.`,
        n.id
      );
    nodeFields(n, notes, [
      'label',
      'shape',
      'group',
      'compartments',
      'style',
      'w',
      'h',
    ]);
    if (n.link !== undefined) notes.dropped('A link on a state', n.id);
    if (n.icon !== undefined) notes.dropped('An icon', n.id);
    const sized = (w: number, h: number): void => {
      if ((n.w !== undefined && n.w !== w) || (n.h !== undefined && n.h !== h))
        notes.dropped('A size', n.id);
    };
    const first = firstEdge.get(n.id);
    const key = suffix.get(n.id) as number;
    if (k === 'start' || k === 'end') {
      sized(k === 'start' ? START : END, k === 'start' ? START : END);
      if (first === undefined)
        notes.add(
          'skipped',
          `"${n.id}" has no transition; a lone [*] cannot be written.`,
          n.id
        );
      continue;
    }
    if (k === 'choice' || k === 'bar') {
      if (k === 'choice') sized(CHOICE, CHOICE);
      else
        sized(
          across ? (BAR[1] as number) : (BAR[0] as number),
          across ? (BAR[0] as number) : (BAR[1] as number)
        );
      if (n.label) notes.dropped('A label on a choice, fork or join', n.id);
      const out = doc.edges.filter(e => e.from === n.id).length;
      const into = doc.edges.filter(e => e.to === n.id).length;
      push(scope, {
        key,
        text: `state ${name(n.id)} <<${k === 'choice' ? 'choice' : out >= into ? 'fork' : 'join'}>>`,
      });
      continue;
    }
    if (n.shape !== undefined && n.shape !== 'round')
      notes.approx(
        `A state is a rounded box; a ${n.shape} is written as one`,
        n.id
      );
    if (n.w !== undefined || n.h !== undefined) notes.dropped('A size', n.id);
    const label = n.label ?? '';
    const rows = n.compartments?.flat() ?? [];
    if ((n.compartments?.length ?? 0) > 1)
      notes.add(
        'not-reimported',
        `The descriptions of "${n.id}" are read back as one compartment.`,
        n.id
      );
    const lines: string[] = [];
    if (label !== n.id)
      lines.push(`state "${escapeText(label)}" as ${name(n.id)}`);
    else if (rows.length)
      notes.add(
        'not-reimported',
        `"${n.id}" has descriptions but no title of its own; the first is read back as its title.`,
        n.id
      );
    for (const r of rows) lines.push(`${name(n.id)} : ${escapeText(r)}`);
    if (
      !lines.length &&
      (first === undefined || firstScope.get(n.id) !== scope)
    )
      lines.push(name(n.id));
    for (const text of lines) push(scope, { key, text });
  }

  // Notes, at the end of the scope they are in, after the state they name.
  for (const n of nodes) {
    if (kinds.get(n.id) !== 'note') continue;
    nodeFields(n, notes, ['label', 'shape', 'group']);
    const target = noteFor.get(n.id);
    if (target === undefined) {
      notes.add(
        'skipped',
        `Note "${n.id}" is tied to no state; a Mermaid state note names one, so it was left out.`,
        n.id
      );
      continue;
    }
    const text = n.label ?? '';
    push(scopeOfNode(n.id), {
      key: Number.POSITIVE_INFINITY,
      text: text.includes('\n')
        ? `note right of ${ref(target)}\n${text
            .split('\n')
            .map(l => `  ${escapeText(l)}`)
            .join('\n')}\nend note`
        : `note right of ${ref(target)} : ${escapeText(text)}`,
    });
  }
  let noteIndex = 0;
  for (const n of nodes)
    if (kinds.get(n.id) === 'note' && noteFor.has(n.id)) {
      if (n.id !== `note:${noteIndex}`)
        notes.renumbered('notes', n.id, `note:${noteIndex}`);
      noteIndex++;
    }

  // Composite blocks go into their parent at the key of their first item.
  const keyOf = (s: Scope): number =>
    Math.min(...s.items.map(i => i.key), Number.POSITIVE_INFINITY);
  const placed = new Set<string>();
  const place = (g: DiagramGroup): void => {
    if (placed.has(g.id)) return;
    placed.add(g.id);
    const scope = scopes.get(g.id) as Scope;
    for (const child of groups) if (parentOf(child.id) === g.id) place(child);
    push(parentOf(g.id), { key: keyOf(scope), scope });
  };
  for (const g of groups) place(g);

  const out = new Lines();
  out.line('stateDiagram-v2');
  out.indent(1);
  if (doc.direction) out.line(`direction ${doc.direction}`);
  const write = (s: Scope): void => {
    const items = [...s.items].sort((a, b) => a.key - b.key || a.seq - b.seq);
    for (const it of items) {
      if (it.scope) {
        const g = it.scope.group as DiagramGroup;
        groupFields(g, notes, ['group', 'label', 'style', 'y', 'h']);
        const label = g.label ?? g.id;
        out.open(
          `state ${label !== g.id ? `"${escapeText(label)}" as ` : ''}${name(g.id)} {`
        );
        write(it.scope);
        out.close('}');
      } else for (const line of (it.text as string).split('\n')) out.line(line);
    }
  };
  write(scopes.get(undefined) as Scope);
  for (const x of [...nodes, ...groups]) {
    const k = kinds.get(x.id) ?? 'state';
    if (k !== 'state' && k !== 'choice' && k !== 'bar') {
      if (
        k === 'start' &&
        x.style &&
        !(
          'shape' in x &&
          x.shape === 'circle' &&
          JSON.stringify(x.style) === '{"color":"slate","fill":"slate"}'
        )
      )
        notes.dropped('A style on a start or end', x.id);
      continue;
    }
    const decl = declarations(x.style, false, notes, x.id);
    if (decl.length) out.line(`style ${name(x.id)} ${decl.join(',')}`);
  }
  for (const [cls, members] of byClass(classes)) {
    const named = members.filter(id => {
      const k = kinds.get(id) ?? 'state';
      return k === 'state' || k === 'choice' || k === 'bar';
    });
    if (named.length) out.line(`class ${named.map(name).join(',')} ${cls}`);
  }
  return out.text();
}
