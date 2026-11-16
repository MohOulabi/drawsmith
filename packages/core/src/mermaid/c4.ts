/**
 * A parsed C4 diagram to a document, laid out in layers with frames.
 *
 * - Persons, systems, containers and components are nodes. The element's
 *   type, as Mermaid prints it above the name (`person`, `system_db`,
 *   `external_container`), is the node's `stereotype`; its label is the
 *   name, then the technology in brackets and the description, each on a
 *   line of its own. Persons carry the `user` icon, the `Db` forms are
 *   cylinders, the `Queue` forms queues, and the `_Ext` forms are drawn in
 *   the `slate` palette colour.
 * - Boundaries and deployment nodes are groups drawn as frames, titled with
 *   their label, their type in brackets (`[SYSTEM]`, `[Docker]`) and a
 *   deployment node's description, each on a line of its own. What is
 *   inside one belongs to it.
 * - Relations are edges, `link:<n>` by their order among the relations:
 *   `BiRel` has a head at both ends and `Rel_Back` one at its start; `Rel_U`,
 *   `Rel_D`, `Rel_L` and `Rel_R` (and their long names) set the sides the
 *   ends leave and arrive by. The label is the relation's label, then the
 *   technology in brackets and the description. Under `C4Dynamic`, and for
 *   `RelIndex` anywhere, the label starts with the relation's number.
 * - `UpdateElementStyle` and `UpdateRelStyle` set colours; `$link` is a
 *   node's link. Everything else Mermaid allows that the document cannot
 *   hold is a warning.
 */
import type {
  C4Arg,
  C4Call,
  C4Diagram,
  C4Statement,
  Label,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  NodeStyle,
  Side,
} from '../model/types';
import { LINK_RE } from '../schema/patterns';
import { cssColor } from './colors';
import type { Say } from './common';
import { accNote, configNotes, idMaker, plain, sayer } from './common';
import { linkId } from './ids';
import type { Warnings } from './warnings';

/** What an element macro makes. */
interface ElementMacro {
  base: 'person' | 'system' | 'container' | 'component';
  variant: '' | 'db' | 'queue';
  ext: boolean;
}

/** The arguments of persons and systems, and of containers and
 *  components, which also take a technology. */
const PLAIN_ARGS = ['alias', 'label', 'descr', 'sprite', 'tags', 'link'];
const TECHN_ARGS = [
  'alias',
  'label',
  'techn',
  'descr',
  'sprite',
  'tags',
  'link',
];
const REL_ARGS = [
  'from',
  'to',
  'label',
  'techn',
  'descr',
  'sprite',
  'tags',
  'link',
];

/** Every element macro by its name. */
const ELEMENTS = new Map<string, ElementMacro>();
for (const base of ['person', 'system', 'container', 'component'] as const)
  for (const variant of base === 'person'
    ? (['' as const] as const)
    : (['', 'db', 'queue'] as const))
    for (const ext of [false, true]) {
      const name = `${base[0]?.toUpperCase()}${base.slice(1)}${variant ? `${variant[0]?.toUpperCase()}${variant.slice(1)}` : ''}${ext ? '_Ext' : ''}`;
      ELEMENTS.set(name, { base, variant, ext });
    }

/** Boundaries and deployment nodes: their arguments and, for the three
 *  whose type is fixed, the type Mermaid prints. */
const BOUNDARIES: Record<string, { args: string[]; type?: string }> = {
  Boundary: { args: ['alias', 'label', 'type', 'tags', 'link'] },
  Enterprise_Boundary: {
    args: ['alias', 'label', 'tags', 'link'],
    type: 'ENTERPRISE',
  },
  System_Boundary: { args: ['alias', 'label', 'tags', 'link'], type: 'SYSTEM' },
  Container_Boundary: {
    args: ['alias', 'label', 'tags', 'link'],
    type: 'CONTAINER',
  },
  Deployment_Node: {
    args: ['alias', 'label', 'type', 'descr', 'sprite', 'tags', 'link'],
  },
};
BOUNDARIES.Node = BOUNDARIES.Deployment_Node as (typeof BOUNDARIES)[string];
BOUNDARIES.Node_L = BOUNDARIES.Node;
BOUNDARIES.Node_R = BOUNDARIES.Node;

/** The sides the ends of a directed relation leave and arrive by. */
const SIDES: Record<string, [Side, Side]> = {
  U: ['top', 'bottom'],
  Up: ['top', 'bottom'],
  D: ['bottom', 'top'],
  Down: ['bottom', 'top'],
  L: ['left', 'right'],
  Left: ['left', 'right'],
  R: ['right', 'left'],
  Right: ['right', 'left'],
};

/** Macros Mermaid documents as not supported yet. */
const NOT_YET =
  /^(AddElementTag|AddRelTag|RoundedBoxShape|EightSidedShape|DashedLine|DottedLine|BoldLine|Lay_\w+)$/;

/** The element type Mermaid prints above an element's name. */
export function c4Stereotype(m: ElementMacro): string {
  return `${m.ext ? 'external_' : ''}${m.base}${m.variant ? `_${m.variant}` : ''}`;
}

/** A relation as read, before its ends are known to exist. */
interface Rel {
  call: C4Call;
  index: number;
  args: Map<string, C4Arg>;
}

/** The arguments of a call by name: positional ones by their place in
 *  `names`, named ones by their own name. Extra and unknown ones are
 *  reported. */
function argsOf(
  say: Say,
  call: C4Call,
  names: readonly string[]
): Map<string, C4Arg> {
  const out = new Map<string, C4Arg>();
  call.args.forEach((a, i) => {
    if (a.name !== undefined) {
      const name = names.find(n => n.toLowerCase() === a.name?.toLowerCase());
      if (name) out.set(name, a);
      else
        say(
          'invalid-value',
          'warning',
          `"${call.name}" has no argument "$${a.name}"; it was skipped.`,
          a.span
        );
      return;
    }
    const name = names[i];
    if (name) out.set(name, a);
    else
      say(
        'invalid-value',
        'warning',
        `"${call.name}" takes ${names.length} arguments; "${a.value.slice(0, 40)}" was skipped.`,
        a.span
      );
  });
  return out;
}

/** An argument's text as a label. */
function label(a: C4Arg): Label {
  return { text: a.value, quote: a.quoted ? 'double' : 'none', span: a.span };
}

export function c4ToDoc(d: C4Diagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);
  const dynamic = d.keyword === 'C4Dynamic';
  const nodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  /** Nodes and groups by alias. */
  const byAlias = new Map<string, DiagramNode | DiagramGroup>();
  const rels: Rel[] = [];
  const elementStyles: [C4Call, Map<string, C4Arg>][] = [];
  const relStyles: [C4Call, Map<string, C4Arg>][] = [];
  let said = { dashed: false, bold: false };

  configNotes(say, d);

  const text = (a: C4Arg | undefined): string =>
    a?.value ? plain(say, label(a)) : '';

  /** Lines of their own: the name, the type or technology in brackets,
   *  the description; empty ones left out, the name always kept. */
  const lines = (name: string, bracket: string, descr: string): string => {
    const parts = [name];
    if (bracket) parts.push(`[${bracket}]`);
    if (descr) parts.push(descr);
    const all = parts.join('\n');
    return all.slice(0, LIMITS.textLength);
  };

  /** Reports the arguments the document has no place for. */
  const lost = (
    call: C4Call,
    args: Map<string, C4Arg>,
    what: 'node' | 'group' | 'edge'
  ): void => {
    for (const key of ['sprite', 'tags'] as const) {
      const a = args.get(key);
      if (a?.value)
        say(
          'unsupported-feature',
          'warning',
          `${key === 'sprite' ? 'A sprite' : 'Tags'} on "${call.name}" ${key === 'sprite' ? 'is' : 'are'} not kept.`,
          a.span
        );
    }
    const link = args.get('link');
    if (link?.value && what !== 'node')
      say(
        'unsupported-feature',
        'warning',
        `A ${what === 'group' ? 'frame' : 'line'} has no link; "${link.value.slice(0, 60)}" was not kept.`,
        link.span
      );
  };

  /** The alias of a call, or undefined with a warning when it has none or
   *  is taken. */
  const alias = (
    call: C4Call,
    args: Map<string, C4Arg>
  ): string | undefined => {
    const a = args.get('alias');
    if (!a?.value) {
      say(
        'invalid-line',
        'warning',
        `"${call.name}" has no alias; it was skipped.`,
        call.span
      );
      return undefined;
    }
    if (byAlias.has(a.value)) {
      say(
        'duplicate-id',
        'warning',
        `"${a.value}" is declared again; this declaration was skipped.`,
        a.span
      );
      return undefined;
    }
    return a.value;
  };

  const element = (
    call: C4Call,
    m: ElementMacro,
    group: string | undefined
  ): void => {
    const args = argsOf(
      say,
      call,
      m.base === 'container' || m.base === 'component' ? TECHN_ARGS : PLAIN_ARGS
    );
    const id = alias(call, args);
    if (id === undefined) return;
    lost(call, args, 'node');
    const node: DiagramNode = { id: docId(id, call.span) };
    const name = lines(
      text(args.get('label')),
      text(args.get('techn')),
      text(args.get('descr'))
    );
    if (name) node.label = name;
    if (m.variant === 'db') node.shape = 'cylinder';
    if (m.variant === 'queue') node.shape = 'queue';
    if (group !== undefined) node.group = group;
    if (m.ext) node.style = { color: 'slate' };
    if (m.base === 'person') node.icon = 'user';
    node.stereotype = c4Stereotype(m);
    const link = args.get('link');
    if (link?.value) {
      if (link.value.length <= LIMITS.linkLength && LINK_RE.test(link.value))
        node.link = link.value;
      else
        say(
          'unsafe-link',
          'warning',
          `The link "${link.value.slice(0, 60)}" is not an http, https, mailto or relative link; it was left out.`,
          link.span
        );
    }
    if (!said.bold && args.get('label')?.value) {
      said = { ...said, bold: true };
      say(
        'formatting-dropped',
        'info',
        'Mermaid draws an element name in bold; here it is in the label font.',
        (args.get('label') as C4Arg).span
      );
    }
    byAlias.set(id, node);
    nodes.push(node);
  };

  const boundary = (
    call: C4Call,
    group: string | undefined
  ): string | undefined => {
    const spec = BOUNDARIES[call.name] as (typeof BOUNDARIES)[string];
    const args = argsOf(say, call, spec.args);
    const id = alias(call, args);
    if (id === undefined) return undefined;
    lost(call, args, 'group');
    if (call.name === 'Node_L' || call.name === 'Node_R')
      say(
        'unsupported-feature',
        'info',
        `"${call.name}" aligns its contents to one side; here it is laid out as "Node".`,
        call.nameSpan
      );
    const g: DiagramGroup = { id: docId(id, call.span) };
    const title = lines(
      text(args.get('label')),
      spec.type ?? text(args.get('type')),
      text(args.get('descr'))
    );
    if (title) g.label = title;
    if (group !== undefined) g.group = group;
    if (!said.dashed) {
      said = { ...said, dashed: true };
      say(
        'unsupported-feature',
        'info',
        'Mermaid draws a boundary with a dashed outline; here it is a frame with a solid one.',
        call.nameSpan
      );
    }
    byAlias.set(id, g);
    groups.push(g);
    return g.id;
  };

  /** Reads a call; returns the group it makes, when it makes one. */
  const read = (
    call: C4Call,
    group: string | undefined
  ): string | undefined => {
    const name = call.name;
    const m = ELEMENTS.get(name);
    if (m) {
      element(call, m, group);
      return undefined;
    }
    if (BOUNDARIES[name]) return boundary(call, group);
    if (
      /^(Rel|BiRel|Rel_(U|Up|D|Down|L|Left|R|Right|Back)|RelIndex)$/.test(name)
    ) {
      const indexed = name === 'RelIndex';
      rels.push({
        call,
        index: rels.length,
        args: argsOf(say, call, indexed ? ['index', ...REL_ARGS] : REL_ARGS),
      });
      return undefined;
    }
    if (name === 'UpdateElementStyle') {
      elementStyles.push([
        call,
        argsOf(say, call, [
          'elementName',
          'bgColor',
          'fontColor',
          'borderColor',
          'shadowing',
          'shape',
          'sprite',
          'techn',
          'legendText',
          'legendSprite',
        ]),
      ]);
      return undefined;
    }
    if (name === 'UpdateRelStyle') {
      relStyles.push([
        call,
        argsOf(say, call, [
          'from',
          'to',
          'textColor',
          'lineColor',
          'offsetX',
          'offsetY',
        ]),
      ]);
      return undefined;
    }
    if (name === 'UpdateLayoutConfig') {
      say(
        'unsupported-feature',
        'info',
        'The shapes and boundaries per row are not kept: the layout places them.',
        call.span
      );
      return undefined;
    }
    if (NOT_YET.test(name)) {
      say(
        'unsupported-feature',
        'warning',
        `"${name}" is not drawn: Mermaid does not support it yet either.`,
        call.span
      );
      return undefined;
    }
    say(
      'invalid-line',
      'warning',
      `"${name}" is not a C4 macro; it was skipped.`,
      call.span
    );
    return undefined;
  };

  const walk = (body: C4Statement[], group: string | undefined): void => {
    for (const st of body)
      switch (st.kind) {
        case 'call':
          read(st, group);
          break;
        case 'block': {
          const inner = read(st.call, group);
          if (
            inner === undefined &&
            !BOUNDARIES[st.call.name] &&
            st.body.length
          )
            say(
              'unsupported-feature',
              'warning',
              `Only boundaries and deployment nodes hold elements; what is inside "${st.call.name}" was read as beside it.`,
              st.call.span
            );
          walk(st.body, inner ?? group);
          break;
        }
        case 'title':
          say(
            'unsupported-feature',
            'info',
            `The title "${st.text.text.slice(0, 60)}" is not drawn.`,
            st.span
          );
          break;
        case 'accTitle':
        case 'accDescr':
          accNote(say, st.kind, st.span);
          break;
        case 'comment':
          break;
      }
  };
  walk(d.body, undefined);

  // Relations, once every element is known: Mermaid draws a relation to an
  // element declared after it.
  const edges: DiagramEdge[] = [];
  for (const r of rels) {
    const from = r.args.get('from');
    const to = r.args.get('to');
    const a = from?.value ? byAlias.get(from.value) : undefined;
    const b = to?.value ? byAlias.get(to.value) : undefined;
    if (!a || !b) {
      const missing = !a ? from : to;
      say(
        'unknown-target',
        'warning',
        missing?.value
          ? `"${r.call.name}" names "${missing.value.slice(0, 60)}", which is not in the diagram; it was skipped.`
          : `"${r.call.name}" needs the aliases of both its ends; it was skipped.`,
        missing?.span ?? r.call.span
      );
      continue;
    }
    lost(r.call, r.args, 'edge');
    const edge: DiagramEdge = { id: linkId(r.index), from: a.id, to: b.id };
    const name = r.call.name;
    if (name === 'BiRel') edge.fromHead = 'solid';
    if (name === 'Rel_Back') {
      edge.fromHead = 'solid';
      edge.toHead = 'none';
    }
    const sides = SIDES[name.slice(4)];
    if (name.startsWith('Rel_') && sides) {
      edge.fromPort = sides[0];
      edge.toPort = sides[1];
    }
    let first = text(r.args.get('label'));
    const index = r.args.get('index');
    const number = index?.value
      ? index.value
      : dynamic
        ? String(r.index + 1)
        : '';
    if (number) first = first ? `${number}: ${first}` : `${number}:`;
    const all = lines(
      first,
      text(r.args.get('techn')),
      text(r.args.get('descr'))
    );
    if (all) edge.label = all;
    edges.push(edge);
  }

  // Colours, once every element and relation is known.
  const colour = (a: C4Arg | undefined) => {
    if (!a?.value) return undefined;
    const c = cssColor(a.value);
    if (!c)
      say(
        'invalid-value',
        'warning',
        `"${a.value.slice(0, 40)}" is not a colour; it was skipped.`,
        a.span
      );
    return c ?? undefined;
  };
  for (const [call, args] of elementStyles) {
    const target = args.get('elementName');
    const item = target?.value ? byAlias.get(target.value) : undefined;
    if (!item) {
      say(
        'unknown-target',
        'warning',
        `"UpdateElementStyle" names "${(target?.value ?? '').slice(0, 60)}", which is not in the diagram.`,
        target?.span ?? call.span
      );
      continue;
    }
    for (const key of [
      'shadowing',
      'shape',
      'sprite',
      'techn',
      'legendText',
      'legendSprite',
    ]) {
      const a = args.get(key);
      if (a?.value)
        say(
          'unsupported-style',
          'warning',
          `"$${key}" in "UpdateElementStyle" is not kept.`,
          a.span
        );
    }
    const style: NodeStyle = { ...item.style };
    const fill = colour(args.get('bgColor'));
    const textColor = colour(args.get('fontColor'));
    const color = colour(args.get('borderColor'));
    if (fill) style.fill = fill;
    if (textColor) style.textColor = textColor;
    if (color) style.color = color;
    if (Object.keys(style).length) item.style = style;
  }
  for (const [call, args] of relStyles) {
    const from = args.get('from')?.value;
    const to = args.get('to')?.value;
    const a = from !== undefined ? byAlias.get(from) : undefined;
    const b = to !== undefined ? byAlias.get(to) : undefined;
    const matched = edges.filter(e => e.from === a?.id && e.to === b?.id);
    if (!a || !b || !matched.length) {
      say(
        'unknown-target',
        'warning',
        `"UpdateRelStyle" names no relation from "${(from ?? '').slice(0, 40)}" to "${(to ?? '').slice(0, 40)}".`,
        call.span
      );
      continue;
    }
    for (const key of ['offsetX', 'offsetY']) {
      const o = args.get(key);
      if (o?.value)
        say(
          'unsupported-feature',
          'info',
          `"$${key}" is not kept: the label placer places the label.`,
          o.span
        );
    }
    const textColor = colour(args.get('textColor'));
    const color = colour(args.get('lineColor'));
    for (const e of matched) {
      const style: EdgeStyle = { ...e.style };
      if (textColor) style.textColor = textColor;
      if (color) style.color = color;
      if (Object.keys(style).length) e.style = style;
    }
  }

  return {
    version: 1,
    nodes,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
