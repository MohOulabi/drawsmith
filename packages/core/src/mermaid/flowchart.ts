/**
 * A parsed flowchart to a document.
 *
 * Nodes keep their Mermaid ids, in the order first mentioned. A subgraph is
 * a group; an id that names a subgraph anywhere is the group, never a node,
 * as in Mermaid, where edges to a subgraph's id end on the subgraph. Each
 * node belongs to one group: of the subgraphs that mention it, the one that
 * closes first, which is Mermaid's rule (the innermost, or the earlier of two
 * siblings). Groups nest as their subgraphs do.
 */

import type {
  FlowClick,
  FlowchartDiagram,
  FlowEdgeProps,
  FlowHead,
  FlowLink,
  FlowLinkStyle,
  FlowNodeRef,
  FlowStatement,
  Label,
  Prop,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import { wholeRunsToStyle } from '../model/runs';
import type {
  ArrowHead,
  DashStyle,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  GroupStyle,
  NodeStyle,
  Routing,
} from '../model/types';
import { ICON_RE, LINK_RE } from '../schema/patterns';
import { hostShapeOf } from './host-class';
import { fitId, linkId, subgraphId } from './ids';
import { labelText } from './labels';
import type { MappedShape } from './shapes';
import { bracketShape, namedShape } from './shapes';
import type { ReadStyle, StyleTarget } from './styles';
import { readStyle } from './styles';
import type { Warnings } from './warnings';
import { addWarning } from './warnings';

/** Stroke width for a thick link (`==>`). Mermaid draws thick links at
 *  about 1.75 times the normal width; the document's edges default to
 *  about 1.6. */
const THICK_WIDTH = 3;

interface NodeAcc {
  first: FlowNodeRef;
  label?: FlowNodeRef;
  shape?: FlowNodeRef;
  props: FlowNodeRef[];
}

interface GroupAcc {
  id: string;
  authored: boolean;
  title?: Label;
  parent?: string;
  span: Span;
  members: string[];
}

interface EdgeAcc {
  from: string;
  to: string;
  link: FlowLink;
  index: number;
}

/** A body being walked: the next statement, the group it is in, and the
 *  group to close when it is done. */
interface Frame {
  body: FlowStatement[];
  i: number;
  group?: GroupAcc;
  closes?: GroupAcc;
}

interface Assign {
  id: string;
  cls: string;
  span: Span;
}

interface StyleStmt {
  id: string;
  styles: string[];
  span: Span;
}

const HEADS: Record<FlowHead, ArrowHead> = {
  none: 'none',
  arrow: 'solid',
  cross: 'cross',
  // Mermaid fills its circle marker with the line colour.
  circle: 'dot',
};

/** Mermaid curve names to routing. */
function curveRouting(name: string): Routing | null {
  const n = name.trim().toLowerCase();
  if (n === 'linear') return 'straight';
  if (n.startsWith('step')) return 'orthogonal';
  if (/^(basis|bump[xy]|cardinal|catmullrom|monotone[xy]?|natural)$/.test(n))
    return 'curved';
  return null;
}

/** Lists by their `id`, keeping source order. */
function byId<T extends { id: string }>(items: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const list = out.get(item.id);
    if (list) list.push(item);
    else out.set(item.id, [item]);
  }
  return out;
}

const NODE_PROPS = new Set(['shape', 'label', 'icon', 'form', 'w', 'h']);

export function flowchartToDoc(d: FlowchartDiagram, w: Warnings): DiagramDoc {
  const nodes = new Map<string, NodeAcc>();
  const order: string[] = [];
  const groups: GroupAcc[] = [];
  const groupById = new Map<string, GroupAcc>();
  const closeOrder: GroupAcc[] = [];
  const edges: EdgeAcc[] = [];
  const defs = new Map<string, { styles: string[]; span: Span }>();
  const assigns: Assign[] = [];
  const styles: StyleStmt[] = [];
  const linkStyles: FlowLinkStyle[] = [];
  const clicks: FlowClick[] = [];
  const edgeProps: FlowEdgeProps[] = [];
  let subgraphs = 0;
  let longLink: Span | undefined;
  let longLinks = 0;

  const note = (
    code: Parameters<typeof addWarning>[1],
    severity: 'warning' | 'info',
    message: string,
    at: Span
  ): void => addWarning(w, code, severity, message, at);

  const seen = (ref: FlowNodeRef, group: GroupAcc | undefined): void => {
    let acc = nodes.get(ref.id);
    if (!acc) {
      acc = { first: ref, props: [] };
      nodes.set(ref.id, acc);
      order.push(ref.id);
    }
    if (ref.label) acc.label = ref;
    if (
      ref.bracket ||
      ref.props?.some(p => p.key === 'shape' || p.key === 'icon')
    )
      acc.shape = ref;
    if (ref.props) acc.props.push(ref);
    for (const cls of ref.classes)
      assigns.push({ id: ref.id, cls, span: ref.span });
    group?.members.push(ref.id);
  };

  // The statements, subgraphs included, walked with a stack of their own
  // rather than by recursion, so that deep nesting cannot exhaust the call
  // stack. A subgraph's group closes when its frame is done.
  const frames: Frame[] = [{ body: d.body, i: 0 }];
  for (;;) {
    const frame = frames[frames.length - 1];
    if (!frame) break;
    const st = frame.body[frame.i++];
    if (!st) {
      frames.pop();
      if (frame.closes) closeOrder.push(frame.closes);
      continue;
    }
    const group = frame.group;
    switch (st.kind) {
      case 'chain':
        for (const g of st.groups) for (const ref of g) seen(ref, group);
        st.links.forEach((link, i) => {
          if (link.length > 1) {
            longLinks++;
            longLink ??= link.span;
          }
          for (const a of st.groups[i] ?? [])
            for (const b of st.groups[i + 1] ?? [])
              edges.push({ from: a.id, to: b.id, link, index: edges.length });
        });
        break;
      case 'subgraph': {
        const index = subgraphs++;
        const id = st.id ?? subgraphId(index);
        const known = st.id ? groupById.get(id) : undefined;
        if (known) {
          note(
            'duplicate-id',
            'info',
            `Subgraph "${id}" is opened a second time; its contents join the first.`,
            st.headerSpan
          );
          if (st.title) known.title = st.title;
          frames.push({ body: st.body, i: 0, group: known });
          break;
        }
        const g: GroupAcc = {
          id,
          authored: st.id !== undefined,
          ...(st.title ? { title: st.title } : {}),
          ...(group ? { parent: group.id } : {}),
          span: st.headerSpan,
          members: [],
        };
        groups.push(g);
        groupById.set(id, g);
        frames.push({ body: st.body, i: 0, group: g, closes: g });
        break;
      }
      case 'direction':
        if (group)
          note(
            'unsupported-feature',
            'info',
            `A subgraph's own direction is not kept; "${group.id}" flows with the whole diagram.`,
            st.span
          );
        break;
      case 'classDef':
        for (const name of st.names) {
          const def = defs.get(name);
          if (def) def.styles.push(...st.styles);
          else defs.set(name, { styles: [...st.styles], span: st.span });
        }
        break;
      case 'class':
        for (const id of st.ids)
          for (const cls of st.classes)
            assigns.push({ id, cls, span: st.span });
        break;
      case 'style':
        styles.push(st);
        break;
      case 'linkStyle':
        linkStyles.push(st);
        break;
      case 'click':
        clicks.push(st);
        break;
      case 'edgeProps':
        edgeProps.push(st);
        break;
      case 'accTitle':
      case 'accDescr':
        note(
          'unsupported-feature',
          'info',
          `"${st.kind}" text is not kept: the document has no place for it.`,
          st.span
        );
        break;
      case 'comment':
        break;
    }
  }

  if (longLink)
    note(
      'unsupported-feature',
      'info',
      `${longLinks === 1 ? 'A link is' : `${longLinks} links are`} drawn longer than one rank in Mermaid ("--->"); layout decides lengths here.`,
      longLink
    );
  if (d.frontMatter) {
    const fm = d.frontMatter;
    const other = fm.raw
      .split('\n')
      .some(l => l.trim() && !/^title\s*:/.test(l.trim()));
    note(
      'ignored-config',
      'info',
      [
        fm.title ? `The title "${fm.title}" is not drawn.` : '',
        other ? 'Front matter settings are not applied.' : '',
      ]
        .filter(Boolean)
        .join(' ') || 'The front matter was skipped.',
      fm.span
    );
  }
  for (const dir of d.directives)
    note(
      'ignored-config',
      'info',
      'The "%%{ }%%" directive was skipped; its settings are not applied.',
      dir
    );

  // Which ids are groups, which are nodes, and where each node belongs.
  const groupIds = new Set(groups.map(g => g.id));
  const nodeIds = order.filter(id => !groupIds.has(id));
  for (const id of order) {
    const acc = nodes.get(id) as NodeAcc;
    if (groupIds.has(id) && (acc.shape || acc.label))
      note(
        'unsupported-feature',
        'info',
        `"${id}" is a subgraph; the shape or label given to it here is not used.`,
        (acc.shape ?? acc.label ?? acc.first).span
      );
  }
  const memberOf = new Map<string, string>();
  for (const g of closeOrder)
    for (const id of g.members)
      if (!groupIds.has(id) && !memberOf.has(id)) memberOf.set(id, g.id);

  // Ids that are too long for the document get a short, stable stand-in.
  const fitted = new Set<string>();
  const docId = (id: string, at: Span): string => {
    const f = fitId(id);
    if (f !== id && !fitted.has(id)) {
      fitted.add(id);
      note(
        'renamed-id',
        'warning',
        `An id longer than ${LIMITS.idLength} characters was shortened to "${f.slice(0, 24)}...".`,
        at
      );
    }
    return f;
  };

  // Styles. A classDef is read once per kind of target, so its warnings
  // appear once however many elements use it.
  const readDefs = new Map<string, ReadStyle>();
  const warnedClasses = new Set<string>();
  const report = (r: ReadStyle, target: StyleTarget, at: Span): void => {
    if (r.unsupported.length)
      note(
        'unsupported-style',
        'warning',
        `Not kept on ${target === 'edge' ? 'an edge' : `a ${target}`}: ${r.unsupported.join(', ')}.`,
        at
      );
    if (r.invalid.length)
      note(
        'invalid-value',
        'warning',
        `Could not read: ${r.invalid.join(', ')}.`,
        at
      );
  };
  const classStyle = (
    cls: string,
    target: StyleTarget,
    at: Span
  ): ReadStyle | undefined => {
    const def = defs.get(cls);
    if (!def) {
      // A class no classDef defines that names a host's shape is the
      // shape, which the node takes below, not a style.
      if (hostShapeOf(cls) !== undefined) return undefined;
      if (!warnedClasses.has(cls)) {
        warnedClasses.add(cls);
        note(
          'unknown-class',
          'warning',
          `Class "${cls}" is never defined with classDef.`,
          at
        );
      }
      return undefined;
    }
    const key = `${target} ${cls}`;
    let r = readDefs.get(key);
    if (!r) {
      r = readStyle(def.styles, target);
      readDefs.set(key, r);
      report(r, target, def.span);
    }
    return r;
  };
  const authoredEdgeIds = new Set<string>();
  for (const e of edges)
    if (e.link.id !== undefined) authoredEdgeIds.add(e.link.id);
  const known = (id: string): boolean =>
    nodes.has(id) || groupIds.has(id) || authoredEdgeIds.has(id);
  for (const a of assigns)
    if (!known(a.id))
      note(
        'unknown-target',
        'warning',
        `"class" names "${a.id}", which is not in the diagram.`,
        a.span
      );
  for (const s of styles)
    if (!known(s.id))
      note(
        'unknown-target',
        'warning',
        `"style" names "${s.id}", which is not in the diagram.`,
        s.span
      );

  const assignsById = byId(assigns);
  const stylesById = byId(styles);

  /** Classes then `style` statements for `id`, in source order. */
  const styleFor = (
    id: string,
    target: StyleTarget,
    base: NodeStyle & GroupStyle & EdgeStyle = {}
  ): {
    style: NodeStyle & GroupStyle & EdgeStyle;
    dash?: boolean;
    dashStyle?: DashStyle;
  } => {
    const style = { ...base };
    let dash: boolean | undefined;
    let dashStyle: DashStyle | undefined;
    const apply = (r: ReadStyle | undefined): void => {
      if (!r) return;
      // A node's dash in one declaration replaces the dots of another.
      if (r.style.dash !== undefined && r.style.dashStyle === undefined)
        delete style.dashStyle;
      Object.assign(style, r.style);
      if (r.dash !== undefined) dash = r.dash;
      if (r.dashStyle !== undefined) dashStyle = r.dashStyle;
    };
    if (target === 'node' && defs.has('default'))
      apply(
        classStyle(
          'default',
          target,
          (defs.get('default') as { span: Span }).span
        )
      );
    for (const a of assignsById.get(id) ?? [])
      apply(classStyle(a.cls, target, a.span));
    for (const s of stylesById.get(id) ?? []) {
      const r = readStyle(s.styles, target);
      report(r, target, s.span);
      apply(r);
    }
    return {
      style,
      ...(dash !== undefined ? { dash } : {}),
      ...(dashStyle !== undefined ? { dashStyle } : {}),
    };
  };

  // Clicks.
  const links = new Map<string, string>();
  for (const c of clicks) {
    if (!nodes.has(c.id) || groupIds.has(c.id)) {
      note(
        'unknown-target',
        'warning',
        `"click" names "${c.id}", which is not a node in the diagram.`,
        c.span
      );
      continue;
    }
    if (c.callback !== undefined)
      note(
        'unsupported-feature',
        'warning',
        `The click callback "${c.callback}" is not kept: the document only holds links.`,
        c.span
      );
    if (c.url !== undefined) {
      if (c.url.length <= LIMITS.linkLength && LINK_RE.test(c.url))
        links.set(c.id, c.url);
      else
        note(
          'unsafe-link',
          'warning',
          `The link "${c.url.slice(0, 60)}" is not an http, https, mailto or relative link; it was left out.`,
          c.span
        );
    }
    const extra = [
      c.tooltip !== undefined ? 'tooltip' : '',
      c.target && c.target !== '_self' ? `"${c.target}" target` : '',
    ].filter(Boolean);
    if (extra.length)
      note(
        'unsupported-feature',
        'info',
        `The click's ${extra.join(' and ')} ${extra.length > 1 ? 'are' : 'is'} not kept.`,
        c.span
      );
  }

  // Nodes.
  const outNodes: DiagramNode[] = [];
  for (const id of nodeIds) {
    const acc = nodes.get(id) as NodeAcc;
    const node: DiagramNode = { id: docId(id, acc.first.idSpan) };
    const lab = acc.label?.label;
    if (lab) {
      const t = labelText(lab);
      node.label = t.text;
      if (t.runs) node.labelRuns = t.runs;
      if (t.lost)
        note(
          'formatting-dropped',
          'info',
          'Formatting a label cannot hold was taken out: only bold, italic, underline and lines through are kept.',
          lab.span
        );
      if (t.unknownEntity)
        note(
          'unknown-entity',
          'info',
          `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
          lab.span
        );
      if (t.truncated)
        note(
          'truncated',
          'warning',
          `The label was cut to ${LIMITS.textLength} characters.`,
          lab.span
        );
    } else node.label = id.slice(0, LIMITS.textLength);

    const shapeRef = acc.shape;
    let mapped: MappedShape | null = null;
    if (shapeRef?.bracket)
      mapped = bracketShape(shapeRef.bracket.open, shapeRef.bracket.close);
    else if (shapeRef?.props) {
      const prop = (k: string): Prop | undefined =>
        shapeRef.props?.find(p => p.key === k);
      const icon = prop('icon');
      const shape = prop('shape');
      if (icon) {
        if (ICON_RE.test(icon.value)) node.icon = icon.value;
        else
          note(
            'invalid-value',
            'warning',
            `"${icon.value}" is not an icon key.`,
            icon.span
          );
        const form = prop('form')?.value.trim().toLowerCase();
        mapped = {
          shape:
            form === 'square'
              ? 'rect'
              : form === 'circle'
                ? 'circle'
                : form === 'rounded'
                  ? 'round'
                  : 'icon',
        };
      } else if (shape) {
        mapped = namedShape(shape.value);
        if (!mapped)
          note(
            'unknown-shape',
            'warning',
            `Mermaid has no shape "${shape.value}"; it is drawn as a rectangle.`,
            shape.span
          );
      }
    }
    if (mapped?.approx)
      note(
        'approximate-shape',
        'info',
        `The ${mapped.approx} shape is drawn as the nearest one, ${mapped.shape}.`,
        (shapeRef as FlowNodeRef).span
      );
    if (mapped && mapped.shape !== 'rect') node.shape = mapped.shape;
    // A class that carries a host's shape, as the writer adds it.
    for (const a of assignsById.get(id) ?? []) {
      const host = defs.has(a.cls) ? undefined : hostShapeOf(a.cls);
      if (host !== undefined) node.shape = host;
    }

    const group = memberOf.get(id);
    if (group !== undefined) node.group = docId(group, acc.first.idSpan);

    for (const ref of acc.props) {
      const skipped: string[] = [];
      for (const p of ref.props ?? []) {
        if (p.key === 'w' || p.key === 'h') {
          const n = Number(p.value);
          if (Number.isFinite(n) && n > 0 && n <= LIMITS.size) node[p.key] = n;
          else
            note(
              'invalid-value',
              'warning',
              `"${p.key}: ${p.value}" is not a usable size.`,
              p.span
            );
        } else if (!NODE_PROPS.has(p.key)) skipped.push(p.key);
      }
      if (skipped.length)
        note(
          'unsupported-feature',
          'warning',
          `Not kept: ${skipped.join(', ')}.`,
          ref.span
        );
    }

    const { style } = styleFor(id, 'node');
    if (Object.keys(style).length) node.style = style as NodeStyle;
    const link = links.get(id);
    if (link !== undefined) node.link = link;
    wholeRunsToStyle(node);
    outNodes.push(node);
  }

  // Groups.
  const outGroups: DiagramGroup[] = [];
  for (const g of groups) {
    const group: DiagramGroup = { id: docId(g.id, g.span) };
    if (g.title) {
      const t = labelText(g.title);
      group.label = t.text;
      if (t.runs) group.labelRuns = t.runs;
      if (t.lost)
        note(
          'formatting-dropped',
          'info',
          'Formatting a title cannot hold was taken out: only bold, italic, underline and lines through are kept.',
          g.title.span
        );
      if (t.unknownEntity)
        note(
          'unknown-entity',
          'info',
          `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
          g.title.span
        );
    } else if (g.authored) group.label = g.id.slice(0, LIMITS.textLength);
    if (g.parent !== undefined) group.group = docId(g.parent, g.span);
    const { style } = styleFor(g.id, 'group');
    if (Object.keys(style).length) group.style = style as GroupStyle;
    wholeRunsToStyle(group);
    outGroups.push(group);
  }

  // Edges.
  const taken = new Set<string>([
    ...outNodes.map(n => n.id),
    ...outGroups.map(g => g.id),
  ]);
  const used = new Set<string>();
  const props = new Map<string, FlowEdgeProps[]>();
  for (const p of edgeProps) {
    const list = props.get(p.id) ?? [];
    list.push(p);
    props.set(p.id, list);
  }
  // linkStyle statements: `default` ones first, then those naming a link.
  const defaultStyles = linkStyles.filter(ls => ls.targets === 'default');
  const indexStyles = new Map<number, FlowLinkStyle[]>();
  for (const ls of linkStyles)
    if (ls.targets !== 'default')
      for (const i of ls.targets) {
        const list = indexStyles.get(i) ?? [];
        list.push(ls);
        indexStyles.set(i, list);
      }
  const outEdges: DiagramEdge[] = [];
  for (const e of edges) {
    const link = e.link;
    let id = linkId(e.index);
    if (link.id !== undefined) {
      const f = fitId(link.id);
      if (taken.has(f) || used.has(f))
        note(
          'renamed-id',
          'warning',
          `Edge id "${link.id.slice(0, 40)}" is already ${taken.has(f) ? 'a node or subgraph id' : 'used by another edge'}; this edge is "${id}".`,
          link.span
        );
      else id = docId(link.id, link.span);
    }
    used.add(id);
    const edge: DiagramEdge = {
      id,
      from: docId(e.from, link.span),
      to: docId(e.to, link.span),
    };
    if (link.label) {
      const t = labelText(link.label);
      edge.label = t.text;
      if (t.runs) edge.labelRuns = t.runs;
      if (t.lost)
        note(
          'formatting-dropped',
          'info',
          'Formatting a label cannot hold was taken out: only bold, italic, underline and lines through are kept.',
          link.label.span
        );
      if (t.unknownEntity)
        note(
          'unknown-entity',
          'info',
          `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
          link.label.span
        );
      if (t.truncated)
        note(
          'truncated',
          'warning',
          `The label was cut to ${LIMITS.textLength} characters.`,
          link.label.span
        );
    }
    if (link.startHead !== 'none') edge.fromHead = HEADS[link.startHead];
    if (link.endHead !== 'arrow') edge.toHead = HEADS[link.endHead];
    let dash = link.stroke === 'dotted';
    let dashStyle: DashStyle | undefined;
    let routing: Routing | undefined;
    const base: EdgeStyle =
      link.stroke === 'thick' ? { strokeWidth: THICK_WIDTH } : {};
    const fromIds: ReturnType<typeof styleFor> =
      link.id !== undefined
        ? styleFor(link.id, 'edge', base)
        : { style: { ...base } };
    const style: EdgeStyle = fromIds.style;
    if (fromIds.dash !== undefined) dash = fromIds.dash;
    if (fromIds.dashStyle !== undefined) dashStyle = fromIds.dashStyle;
    for (const ls of [...defaultStyles, ...(indexStyles.get(e.index) ?? [])]) {
      if (ls.interpolate !== undefined)
        routing = curveRouting(ls.interpolate) ?? routing;
      const r = readStyle(ls.styles, 'edge');
      Object.assign(style, r.style);
      if (r.dash !== undefined) dash = r.dash;
      if (r.dashStyle !== undefined) dashStyle = r.dashStyle;
    }
    for (const p of link.id !== undefined ? (props.get(link.id) ?? []) : [])
      for (const prop of p.props) {
        if (prop.key === 'curve') {
          const r = curveRouting(prop.value);
          if (r) routing = r;
          else
            note(
              'invalid-value',
              'warning',
              `"${prop.value}" is not a curve this reader knows.`,
              prop.span
            );
        }
      }
    if (dash) edge.dash = true;
    if (dash && dashStyle === 'dotted') edge.dashStyle = 'dotted';
    if (routing) edge.routing = routing;
    if (Object.keys(style).length) edge.style = style;
    if (link.stroke === 'invisible') edge.hidden = true;
    outEdges.push(edge);
  }

  // Statement-level warnings for linkStyle and edge properties, once each.
  for (const ls of linkStyles) {
    if (ls.targets !== 'default') {
      const missing = ls.targets.filter(i => i >= edges.length);
      if (missing.length)
        note(
          'unknown-target',
          'warning',
          `"linkStyle" names link ${missing.join(', ')}, but the diagram has ${edges.length} link${edges.length === 1 ? '' : 's'} (counted from 0).`,
          ls.span
        );
    }
    if (ls.interpolate !== undefined && !curveRouting(ls.interpolate))
      note(
        'invalid-value',
        'warning',
        `"${ls.interpolate}" is not a curve this reader knows.`,
        ls.span
      );
    report(readStyle(ls.styles, 'edge'), 'edge', ls.span);
  }
  for (const p of edgeProps) {
    const skipped = p.props.filter(x => x.key !== 'curve').map(x => x.key);
    if (skipped.length)
      note(
        'unsupported-feature',
        'info',
        `Not kept on edge "${p.id}": ${skipped.join(', ')}.`,
        p.span
      );
  }

  return {
    version: 1,
    kind: 'flowchart',
    ...(d.direction
      ? { direction: d.direction.value === 'TD' ? 'TB' : d.direction.value }
      : {}),
    nodes: outNodes,
    edges: outEdges,
    ...(outGroups.length ? { groups: outGroups } : {}),
  };
}
