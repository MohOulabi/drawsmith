/**
 * A parsed mind map to a document.
 *
 * Every Mermaid node is one node, and every node but a root has one flow
 * edge from its parent, with no arrowhead; the document's kind is
 * `mindmap`, so layout draws it round its root with curved edges. A node
 * keeps the id written before its shape (`root` in `root((Launch))`); a
 * node with none, or whose id an earlier node already has (Mermaid allows
 * that in a mind map), is `node:<n>`, where n counts every node from 0 in
 * source order. Edges are `link:<n>`, counted the same way. No Mermaid id
 * holds a `:` unwrapped (one that does is wrapped in double quotes), so
 * these never collide with one, and text appended later never changes an
 * id already given.
 */
import type {
  Label,
  MindmapDiagram,
  MindmapNode,
  MindmapShape,
  Span,
} from '../mermaid-parser';
import type { BuiltinShape, DiagramDoc, DiagramNode } from '../model/types';
import { ICON_RE } from '../schema/patterns';
import { accNote, configNotes, idMaker, plain, sayer } from './common';
import { hostShapeOf } from './host-class';
import { linkId } from './ids';
import type { Warnings } from './warnings';

/** Each Mermaid shape's nearest shape in the catalogue. Mermaid draws bare
 *  text as a box with only its bottom edge, which is a mind map's own look
 *  for a topic that names no shape (a leaf on a line, a first-level branch
 *  as a pill), so bare text names none. The bang, a burst, has no
 *  counterpart: the star is too small inside to hold a label, so it is a
 *  speech bubble. */
const SHAPES: Record<MindmapShape, BuiltinShape | undefined> = {
  default: undefined,
  square: 'rect',
  rounded: 'round',
  circle: 'circle',
  bang: 'callout',
  cloud: 'cloud',
  hexagon: 'hexagon',
};

/** The built-in icon names, which a Font Awesome name may share. */
const BUILTIN_ICONS = new Set(
  'actor api badge bell bolt branch broadcast browser bug building bulb calendar camera card cart certificate chart chat clock cloud cluster container cpu database desktop eye file filter firewall folder gear globe key laptop link loadbalancer lock mail mobile network package pin printer queue robot rocket router search server service shield storage switch sync tablet terminal user users warning wifi'.split(
    ' '
  )
);

/** Font Awesome names drawn with a built-in icon of another name. */
const FONT_AWESOME: Record<string, string> = {};
for (const [icon, names] of [
  [
    'warning',
    'triangle-exclamation exclamation-triangle circle-exclamation exclamation-circle',
  ],
  ['search', 'magnifying-glass'],
  ['gear', 'gears cog cogs'],
  ['mail', 'envelope'],
  ['bulb', 'lightbulb'],
  ['chat', 'comment comments message'],
  ['shield', 'shield-halved shield-alt'],
  ['cart', 'cart-shopping shopping-cart'],
  ['mobile', 'mobile-screen mobile-alt mobile-screen-button'],
  ['chart', 'chart-line chart-bar chart-pie chart-simple'],
  ['calendar', 'calendar-days calendar-alt'],
  ['pin', 'location-dot map-marker map-pin thumbtack'],
  ['branch', 'code-branch'],
  ['file', 'file-lines file-alt'],
  ['folder', 'folder-open'],
  ['users', 'user-group user-friends'],
  ['user', 'circle-user user-circle'],
  ['globe', 'earth-americas earth-europe'],
  ['sync', 'rotate arrows-rotate sync-alt'],
  ['card', 'credit-card'],
  ['cpu', 'microchip'],
  ['printer', 'print'],
  ['broadcast', 'tower-broadcast satellite-dish'],
  ['network', 'network-wired'],
  ['package', 'box cube'],
] as const)
  for (const name of names.split(' ')) FONT_AWESOME[name] = icon;

/** Font Awesome's style classes, which name no icon. */
const FA_STYLES =
  /^fa-(solid|regular|brands|light|thin|duotone|sharp|fw|lg|xl|[0-9]x)$/;

export function mindmapToDoc(d: MindmapDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);
  configNotes(say, d);

  const list: MindmapNode[] = [];
  for (const st of d.body) if (st.kind === 'node') list.push(st);
  const ids: string[] = [];
  const used = new Set<string>();
  const nodes: DiagramNode[] = list.map((n, i) => {
    let id = `node:${i}`;
    if (n.id !== undefined) {
      const own = docId(n.id, n.idSpan as Span);
      if (!used.has(own)) id = own;
      else
        say(
          'renamed-id',
          'info',
          `An earlier node already has the id "${n.id}"; this one is "${id}".`,
          n.idSpan as Span
        );
    }
    used.add(id);
    ids.push(id);
    const node: DiagramNode = { id, label: plain(say, n.label as Label) };
    const shape = SHAPES[n.shape];
    if (shape !== undefined) node.shape = shape;
    if (n.shape === 'bang')
      say(
        'approximate-shape',
        'info',
        'A bang is drawn as a speech bubble (`callout`), the nearest shape there is.',
        n.span
      );
    return node;
  });

  let classes: Span | undefined;
  for (const st of d.body) {
    if (st.kind === 'icon') {
      const node = nodes[st.node] as DiagramNode;
      const key = iconKey(st.text);
      if (key.icon) node.icon = key.icon;
      if (key.say)
        say(
          'unsupported-feature',
          key.icon ? 'info' : 'warning',
          key.say,
          st.span
        );
    } else if (st.kind === 'class') {
      // A class that carries a host's shape is the shape; any other names
      // a CSS rule.
      const node = nodes[st.node] as DiagramNode;
      for (const name of st.names) {
        const host = hostShapeOf(name);
        if (host !== undefined) node.shape = host as `custom:${string}`;
        else classes ??= st.span;
      }
    } else if (st.kind === 'accTitle' || st.kind === 'accDescr')
      accNote(say, st.kind, st.span);
  }
  if (classes)
    say(
      'unsupported-feature',
      'info',
      'Mind map classes name CSS rules on the page Mermaid draws in, which the document cannot see; they were not kept.',
      classes
    );

  const edges = [];
  for (let i = 0; i < list.length; i++) {
    const up = (list[i] as MindmapNode).parent;
    if (up === undefined) continue;
    edges.push({
      id: linkId(edges.length),
      from: ids[up] as string,
      to: ids[i] as string,
      toHead: 'none' as const,
    });
  }
  return { version: 1, kind: 'mindmap', nodes, edges };
}

/**
 * The icon key for what `::icon(...)` holds, and what to say about it. A
 * single key (`server`, `logos:aws-lambda`) is kept as written. A Font
 * Awesome class (`fa fa-book`) has no counterpart in an icon set, so it is
 * drawn with the built-in icon of the same or a matching name when there
 * is one and left out otherwise; other icon fonts are left out.
 */
function iconKey(text: string): { icon?: string; say?: string } {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 1 && ICON_RE.test(words[0] as string))
    return { icon: words[0] as string };
  const fa = words.find(x => x.startsWith('fa-') && !FA_STYLES.test(x));
  if (fa) {
    const name = fa.slice(3);
    const icon = BUILTIN_ICONS.has(name) ? name : FONT_AWESOME[name];
    if (icon)
      return {
        icon,
        say: `The Font Awesome icon "${fa}" is drawn with the built-in "${icon}" icon.`,
      };
    return {
      say: `The Font Awesome icon "${fa}" has no counterpart in the built-in icons; it was left out.`,
    };
  }
  return {
    say: `The icon "${text}" is not an icon key the document can hold; it was left out.`,
  };
}
