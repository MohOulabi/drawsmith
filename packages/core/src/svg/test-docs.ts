/**
 * Sample documents for the golden tests and the gallery: every built-in
 * shape, every arrowhead at both ends, labels in Arabic and in mixed
 * directions, a long label that wraps, class and entity boxes, nested and
 * collapsed groups, and each routing. Test and script use only.
 */
import { ARROW_HEADS, BUILTIN_SHAPES, PALETTE_KEYS } from '../model/constants';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';

/** A sample and the grid it is laid out on. */
export interface Sample {
  name: string;
  doc: DiagramDoc;
  columns?: number;
  /** Laid out as a sequence diagram rather than on a grid. */
  sequence?: boolean;
  /** Drawn with the icon set of this name in `TEST_ICON_SETS`. */
  icons?: string;
  /** Drawn with the shapes of this name in `TEST_SHAPE_SETS`. */
  shapes?: string;
}

function shapes(): Sample {
  const nodes: DiagramNode[] = BUILTIN_SHAPES.map((shape, i) => ({
    id: shape,
    label: shape === 'fragment' ? 'loop' : shape,
    shape,
    style: { color: PALETTE_KEYS[i % PALETTE_KEYS.length] },
  }));
  return { name: 'shapes', doc: { version: 1, nodes, edges: [] }, columns: 6 };
}

function arrowheads(): Sample {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  ARROW_HEADS.forEach((head, i) => {
    nodes.push(
      { id: `a${i}`, label: head, w: 110, h: 40 },
      { id: `b${i}`, label: head, w: 110, h: 40, style: { color: 'slate' } }
    );
    edges.push({
      id: `e${i}`,
      from: `a${i}`,
      to: `b${i}`,
      fromHead: head,
      toHead: head,
      routing: 'straight',
      ...(i % 3 === 1 && { dash: true }),
      ...(i % 4 === 2 && { style: { color: 'rose' as const } }),
    });
  });
  return {
    name: 'arrowheads',
    doc: { version: 1, kind: 'class', nodes, edges },
    columns: 2,
  };
}

function labels(): Sample {
  return {
    name: 'labels',
    doc: {
      version: 1,
      kind: 'flowchart',
      nodes: [
        {
          id: 'long',
          label:
            'Validate the payment details, reserve the stock and send the confirmation email',
        },
        {
          id: 'ar',
          label: 'خدمة الدفع الإلكتروني',
          style: { color: 'indigo' },
        },
        {
          id: 'mixed',
          label: 'طلب API جديد عبر HTTPS',
          shape: 'round',
          style: { color: 'amber' },
        },
        {
          id: 'lines',
          label: 'First line\nSecond line',
          shape: 'stadium',
          style: { color: 'emerald' },
        },
        {
          id: 'decide',
          label: 'Is the customer already signed in?',
          shape: 'diamond',
          style: { color: 'violet' },
        },
        {
          id: 'hex',
          label: 'Prepare the release notes',
          shape: 'hexagon',
          style: { color: 'sky' },
        },
        {
          id: 'small',
          label: 'A label far too long for the size its author fixed',
          w: 120,
          h: 44,
          style: { color: 'rose' },
        },
        {
          id: 'left',
          label: 'Aligned left, at the top',
          w: 190,
          h: 80,
          style: { align: 'left', valign: 'top', color: 'slate' },
        },
        {
          id: 'stereo',
          label: 'Order service',
          stereotype: 'service',
          style: { fill: '#fde68a', color: '#b45309', textColor: '#451a03' },
        },
        {
          id: 'serif',
          label: 'Serif, 18, bold',
          style: { font: 'serif', fontSize: 18, fontWeight: 700 },
        },
        {
          id: 'icon',
          label: 'Database',
          icon: 'database',
          style: { color: 'teal' },
        },
        { id: 'bar', label: 'fork', shape: 'bar' },
      ],
      edges: [
        { id: 'l1', from: 'long', to: 'ar', label: 'نعم' },
        { id: 'l2', from: 'ar', to: 'mixed', label: 'then call the API' },
        { id: 'l3', from: 'decide', to: 'hex', label: 'yes, publish it' },
      ],
    },
    columns: 4,
  };
}

function classAndEr(): Sample {
  return {
    name: 'class-and-er',
    doc: {
      version: 1,
      kind: 'class',
      nodes: [
        {
          id: 'account',
          label: 'BankAccount',
          style: { color: 'teal' },
          stereotype: 'entity',
          compartments: [
            ['-Money balance', '-AccountStatus status'],
            ['+open(Money initial)', '+deposit(Money amount)', '+close()'],
          ],
        },
        {
          id: 'store',
          label: 'EventStore',
          style: { color: 'amber' },
          stereotype: 'interface',
          compartments: [
            [
              '+append(UUID id, long expectedVersion, List<DomainEvent> events)',
              '+load(UUID id) List<DomainEvent>',
            ],
          ],
        },
        {
          id: 'workspace',
          label: 'workspace',
          style: { color: 'indigo' },
          stereotype: 'table',
          compartments: [
            [
              'PK  id              uuid',
              'FK  organization_id uuid',
              'UK  slug            text',
              '    region          text',
            ],
          ],
        },
        {
          id: 'empty',
          label: 'Marker',
          style: { color: 'slate' },
          compartments: [[], []],
        },
      ],
      edges: [
        {
          id: 'c1',
          from: 'account',
          to: 'store',
          toHead: 'open',
          dash: true,
          label: 'uses',
        },
        {
          id: 'c2',
          from: 'workspace',
          to: 'empty',
          fromHead: 'one',
          toHead: 'zeroOrMany',
          fromLabel: '1',
          toLabel: '0..*',
        },
      ],
    },
    columns: 2,
  };
}

function groups(): Sample {
  return {
    name: 'groups',
    doc: {
      version: 1,
      kind: 'flowchart',
      groups: [
        { id: 'cloud', label: 'Cloud region', style: { color: 'sky' } },
        {
          id: 'vpc',
          label: 'Private network',
          group: 'cloud',
          style: { color: 'indigo' },
        },
        {
          id: 'ops',
          label: 'Operations',
          collapsed: true,
          style: { color: 'amber' },
        },
        { id: 'ar', label: 'منطقة البيانات', style: { color: 'emerald' } },
      ],
      nodes: [
        { id: 'web', label: 'Web app', group: 'cloud' },
        { id: 'api', label: 'API', group: 'vpc', shape: 'round' },
        {
          id: 'db',
          label: 'Orders DB',
          group: 'vpc',
          shape: 'cylinder',
          style: { color: 'amber' },
        },
        { id: 'mon', label: 'Monitoring', group: 'ops' },
        { id: 'arn', label: 'قاعدة البيانات', group: 'ar', shape: 'cylinder' },
        { id: 'gone', label: 'Hidden', hidden: true },
      ],
      edges: [
        { id: 'g1', from: 'web', to: 'api', label: 'HTTPS' },
        { id: 'g2', from: 'api', to: 'db' },
        { id: 'g3', from: 'mon', to: 'api', dash: true },
        {
          id: 'g4',
          from: 'db',
          to: 'arn',
          routing: 'curved',
          label: 'replica',
        },
        { id: 'g5', from: 'web', to: 'gone' },
      ],
    },
    columns: 2,
  };
}

function routing(): Sample {
  return {
    name: 'routing',
    doc: {
      version: 1,
      kind: 'mindmap',
      nodes: [
        {
          id: 'root',
          label: 'Launch',
          shape: 'circle',
          style: { color: 'violet' },
        },
        { id: 'a', label: 'Docs', shape: 'stadium' },
        {
          id: 'b',
          label: 'Pricing',
          shape: 'stadium',
          style: { color: 'amber' },
        },
        { id: 'c', label: 'Press', shape: 'stadium', style: { color: 'rose' } },
      ],
      edges: [
        { id: 'r1', from: 'root', to: 'a' },
        {
          id: 'r2',
          from: 'root',
          to: 'b',
          routing: 'straight',
          toHead: 'none',
        },
        {
          id: 'r3',
          from: 'root',
          to: 'c',
          routing: 'orthogonal',
          label: 'week 2',
        },
        { id: 'r4', from: 'b', to: 'b', label: 'loop', routing: 'orthogonal' },
      ],
    },
    columns: 2,
  };
}

function fills(): Sample {
  return {
    name: 'fills',
    doc: {
      version: 1,
      kind: 'flowchart',
      groups: [
        {
          id: 'pale',
          label: 'Pale frame',
          style: { fill: '#fef3c7', color: '#b45309' },
        },
        { id: 'deep', label: 'Deep frame', style: { fill: '#1e3a8a' } },
      ],
      nodes: [
        {
          id: 'pink',
          label: 'Canary 5%',
          style: { fill: '#fee2e2', color: '#dc2626' },
        },
        {
          id: 'navy',
          label: 'Deep fill',
          style: { fill: '#1e293b', color: '#0f172a' },
        },
        {
          id: 'own',
          label: 'Own text colour',
          style: { fill: '#fee2e2', color: '#dc2626', textColor: '#7c2d12' },
        },
        { id: 'half', label: 'Half transparent', style: { fill: '#1e293b99' } },
        {
          id: 'faint',
          label: 'Mostly transparent',
          style: { fill: '#1e293b33' },
        },
        { id: 'key', label: 'Palette fill', style: { fill: 'amber' } },
        {
          id: 'tint',
          label: 'Tint of a hex colour',
          style: { color: '#7c3aed' },
        },
        {
          id: 'table',
          label: 'account',
          stereotype: 'table',
          style: { fill: '#0f766e', color: '#134e4a' },
          compartments: [['PK  id     uuid', '    owner  text']],
        },
        { id: 'inpale', label: 'In a pale frame', group: 'pale' },
        {
          id: 'indeep',
          label: 'In a deep frame',
          group: 'deep',
          style: { fill: '#dbeafe' },
        },
      ],
      edges: [{ id: 'f1', from: 'pink', to: 'navy', label: 'promote' }],
    },
    columns: 4,
  };
}

function messages(): Sample {
  const m = (
    id: string,
    from: string,
    to: string,
    label: string,
    extra: Partial<DiagramEdge> = {}
  ): DiagramEdge => ({ id, from, to, label, variant: 'message', ...extra });
  return {
    name: 'sequence',
    sequence: true,
    doc: {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'user', label: 'Shopper', shape: 'lifeline', icon: 'user' },
        {
          id: 'web',
          label: 'Web app',
          shape: 'lifeline',
          style: { color: 'indigo' },
        },
        {
          id: 'api',
          label: 'Orders API',
          shape: 'lifeline',
          style: { color: 'amber' },
        },
        {
          id: 'job',
          label: 'Export job',
          shape: 'lifeline',
          createAt: 6,
          destroyAt: 8,
          style: { color: 'rose' },
        },
        {
          id: 'bar',
          label: '',
          shape: 'rect',
          lifeline: 'api',
          messageRange: { from: 1, to: 4 },
        },
        {
          id: 'band',
          label: '',
          shape: 'fragment',
          messageRange: { from: 6, to: 8 },
          style: { fill: '#e0f2fe', strokeWidth: 0 },
        },
        {
          id: 'alt',
          label: 'alt',
          shape: 'fragment',
          messageRange: { from: 2, to: 4 },
          guard: 'in stock',
          branches: [{ at: 4, label: 'else sold out' }],
        },
        {
          id: 'note',
          label:
            'Prices are fixed when the order is placed, never when it is paid',
          shape: 'note',
          lifeline: 'web',
          lifelineTo: 'api',
          messageRange: { from: 5, to: 5 },
        },
      ],
      edges: [
        m('m0', 'user', 'web', 'Place order (call)'),
        m('m1', 'web', 'api', 'POST /orders', { messageType: 'async' }),
        m('m2', 'api', 'api', 'reserve stock'),
        m('m3', 'api', 'web', '201 Created', { messageType: 'return' }),
        m('m4', 'api', 'web', 'lost reply', { toHead: 'cross' }),
        m('m5', 'web', 'api', 'plain line', { toHead: 'none' }),
        m('m6', 'api', 'job', 'start export'),
        m('m7', 'web', 'api', 'two-way sync', { fromHead: 'solid' }),
        m('m8', 'api', 'job', 'stop', {
          messageType: 'return',
          toHead: 'cross',
        }),
      ],
    },
  };
}

function rightToLeft(): Sample {
  return {
    name: 'sequence-rtl',
    sequence: true,
    doc: {
      version: 1,
      kind: 'sequence',
      direction: 'RL',
      nodes: [
        { id: 'c', label: 'العميل', shape: 'lifeline', icon: 'user' },
        { id: 'b', label: 'تطبيق البنك', shape: 'lifeline' },
        {
          id: 'f',
          label: 'alt',
          shape: 'fragment',
          messageRange: { from: 0, to: 1 },
          guard: 'تمت العملية خلال ثوانٍ',
          branches: [{ at: 1, label: 'else انتهت المهلة' }],
          style: { align: 'right' },
        },
      ],
      edges: [
        {
          id: 'r0',
          from: 'b',
          to: 'c',
          label: 'تم التحويل بنجاح',
          variant: 'message',
          messageType: 'return',
        },
        {
          id: 'r1',
          from: 'b',
          to: 'c',
          label: 'العملية قيد المعالجة',
          variant: 'message',
          messageType: 'return',
        },
      ],
    },
  };
}

/** Icons in boxes and as `icon` nodes, drawn with a set. */
function icons(): Sample {
  return {
    name: 'icons',
    icons: 'test',
    columns: 4,
    doc: {
      version: 1,
      nodes: [
        { id: 'db', label: 'Orders database', icon: 'database' },
        {
          id: 'server',
          label: 'Web server',
          shape: 'round',
          icon: 'server',
          style: { color: 'indigo', iconColor: 'amber' },
        },
        {
          id: 'left',
          label: 'Aligned left',
          icon: 'server',
          style: { align: 'left', color: 'slate' },
        },
        {
          id: 'fixed',
          label: 'Fixed size',
          icon: 'database',
          w: 150,
          h: 60,
          style: { color: 'rose' },
        },
        {
          id: 'big',
          label: 'Big glyph',
          icon: 'globe',
          style: { iconSize: 40, iconGap: 12, color: 'violet' },
        },
        { id: 'internet', label: 'Internet', shape: 'icon', icon: 'cloud' },
        {
          id: 'users',
          label: 'Customers in the shop and online',
          shape: 'icon',
          icon: 'user',
          style: { color: 'emerald' },
        },
        {
          id: 'actor',
          label: 'Customer',
          shape: 'icon',
          icon: 'actor',
          w: 64,
          h: 96,
          style: { color: 'slate' },
        },
        { id: 'missing', label: 'Not in the set', shape: 'icon', icon: 'nope' },
        {
          id: 'arabic',
          label: 'قاعدة البيانات',
          icon: 'database',
          style: { color: 'sky' },
        },
      ],
      edges: [
        { id: 'e1', from: 'internet', to: 'server' },
        { id: 'e2', from: 'server', to: 'db' },
      ],
    },
  };
}

/** A host's own icons: prefixed names, one keeping its own colours. */
function hostIcons(): Sample {
  return {
    name: 'icons-host',
    icons: 'host',
    columns: 3,
    doc: {
      version: 1,
      nodes: [
        { id: 'q', label: 'Queue', shape: 'icon', icon: 'acme:queue' },
        {
          id: 'r',
          label: 'Ring in a box',
          icon: 'acme:ring',
          style: { color: 'amber' },
        },
        { id: 'x', label: 'Unknown icon', icon: 'acme:none' },
      ],
      edges: [{ id: 'e', from: 'q', to: 'r' }],
    },
  };
}

/** The sequence sample with a set that has `user`: actor heads. */
function actorHeads(): Sample {
  return { ...messages(), name: 'sequence-icons', icons: 'test' };
}

/**
 * The words a scene item carries beyond its elements, each used once: a
 * link on a node turned by 30 degrees, and opacity on a node, an edge and
 * a frame. Every output is held to
 * this one document, and `scene-words.losses.ts` beside it lists what each
 * does not keep. Every node is placed, so each layout draws the same
 * picture: one node lies over another to show that a faded node is faded
 * as one picture, a faded line has a label whose backing stays whole, a
 * faded frame has a title and a label over it, and one line is straight
 * with no heads.
 *
 * The third row and the second frame are the shadows. A small node, 40
 * by 14, has the high one, which reaches twice its height below it. A
 * node has the low one and is faded. An icon the document carries has
 * its label under it and names the low one, and casts none: only an
 * outline casts, never an icon or words. A node names a shadow the theme
 * lacks, which draws none and is reported. A frame with the high one
 * stands at the right and bottom edge of the picture, which must grow to
 * hold it, around a member with none.
 *
 * Two outlines are dashed, the plain node's and the frame that casts,
 * whose padding of 24 also widens the room round its member.
 */
export function sceneWords(): Sample {
  const box = { w: 150, h: 56 };
  return {
    name: 'scene-words',
    doc: {
      version: 1,
      kind: 'flowchart',
      icons: [
        {
          id: 'disc',
          viewBox: [0, 0, 24, 24],
          paths: [
            { d: 'M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2Z', paint: 'fill' },
          ],
        },
      ],
      groups: [
        {
          id: 'faded',
          label: 'A faded frame',
          style: { color: 'indigo', fill: 'sky', opacity: 0.5 },
        },
        {
          id: 'cast',
          label: 'A frame that casts',
          style: { shadow: 'high', dash: true, padding: 24 },
        },
      ],
      nodes: [
        {
          id: 'linked',
          label: 'Linked',
          link: 'https://example.com/docs?page=1&tab=2',
          x: 40,
          y: 40,
          ...box,
          angle: 30,
        },
        {
          id: 'under',
          label: 'Under',
          x: 320,
          y: 24,
          ...box,
          style: { color: 'amber', fill: 'amber' },
        },
        {
          id: 'over',
          label: 'Over',
          x: 400,
          y: 56,
          ...box,
          style: { color: 'teal', opacity: 0.4 },
        },
        {
          id: 'plain',
          label: 'Plain',
          x: 700,
          y: 56,
          ...box,
          style: { dash: true },
        },
        {
          id: 'inside',
          label: 'Inside',
          group: 'faded',
          x: 40,
          y: 260,
          ...box,
        },
        {
          id: 'beside',
          label: 'Beside',
          group: 'faded',
          x: 420,
          y: 260,
          ...box,
        },
        {
          id: 'low-faded',
          label: 'Low, faded',
          x: 40,
          y: 136,
          ...box,
          style: { shadow: 'low', opacity: 0.5 },
        },
        {
          id: 'small',
          label: '',
          x: 280,
          y: 150,
          w: 40,
          h: 14,
          style: { shadow: 'high' },
        },
        {
          id: 'glyph',
          label: 'Under it',
          shape: 'icon',
          icon: 'doc:disc',
          x: 420,
          y: 130,
          style: { shadow: 'low' },
        },
        {
          id: 'unknown',
          label: 'Not in the theme',
          x: 560,
          y: 136,
          ...box,
          style: { shadow: 'nowhere' },
        },
        {
          id: 'held',
          label: 'Held',
          group: 'cast',
          x: 740,
          y: 280,
          ...box,
        },
      ],
      edges: [
        {
          id: 'half',
          from: 'linked',
          to: 'under',
          label: 'half',
          style: { opacity: 0.5 },
        },
        {
          id: 'bare',
          from: 'over',
          to: 'plain',
          routing: 'straight',
          fromHead: 'none',
          toHead: 'none',
        },
        { id: 'across', from: 'inside', to: 'beside', label: 'over the frame' },
      ],
    },
  };
}

/**
 * A host's shape in its two states: `custom:fixture-card`, which the
 * `card` shapes define with two parts at an opacity of their own, and
 * `custom:not-given`, which nothing defines. Drawn with the `card`
 * shapes, the first two nodes are cards, one of them faded as a whole on
 * top of its parts' own opacity, and the third is the rectangle a shape
 * with no definition is drawn as, which sizing says with one
 * `shape-not-drawn` note. Every node is placed, so each layout draws the
 * same picture. Every output that draws shapes is held to it beside
 * `sceneWords`, and `scene-words.losses.ts` says what each keeps of it.
 */
export function hostShapes(): Sample {
  return {
    name: 'host-shapes',
    shapes: 'card',
    doc: {
      version: 1,
      kind: 'flowchart',
      nodes: [
        {
          id: 'card',
          label: 'Card',
          shape: 'custom:fixture-card',
          x: 40,
          y: 40,
          w: 150,
          h: 72,
        },
        {
          id: 'faint',
          label: 'Faint',
          shape: 'custom:fixture-card',
          x: 280,
          y: 40,
          w: 150,
          h: 72,
          style: { color: 'teal', opacity: 0.5 },
        },
        {
          id: 'stray',
          label: 'Stray',
          shape: 'custom:not-given',
          x: 520,
          y: 48,
          w: 150,
          h: 56,
        },
      ],
      edges: [
        { id: 'first', from: 'card', to: 'faint' },
        { id: 'second', from: 'faint', to: 'stray' },
      ],
    },
  };
}

/**
 * Turned nodes, each placed, in an org chart so that its manager line
 * shows a tree's nodes turn too. The first row casts the high shadow at 0,
 * 45, 90, 180 and 30 degrees: it falls below each on the page, never beside
 * or above it. Below them a diamond turned 20 degrees has a line from a
 * fixed place on its own right side; a host's box with a named port is
 * turned a quarter, the port's line leaving from what is now its bottom;
 * an hourglass turned with its label below it, the label turned with it.
 * At the bottom a stack whose first member says 40 degrees, which a stack
 * ignores, and a manager with a report turned 15 degrees. On the right a
 * delay mirrored across, its round side now on the left, with a line
 * from a fixed place on its own left side, a trapezoid mirrored down, and
 * a card mirrored both ways and turned 30 degrees, its cut corner now at
 * the bottom right, its words upright. Drawn with the `card` shapes.
 */
export function rotated(): Sample {
  const box = { w: 140, h: 56 };
  const cast = (id: string, x: number, angle?: number): DiagramNode => ({
    id,
    label: angle === undefined ? 'Upright' : `Turned ${angle}`,
    x,
    y: 40,
    ...box,
    ...(angle === undefined ? {} : { angle }),
    style: { shadow: 'high' },
  });
  return {
    name: 'rotated',
    shapes: 'card',
    doc: {
      version: 1,
      kind: 'org',
      groups: [
        {
          id: 'pile',
          label: 'A stack',
          x: 40,
          y: 420,
          w: 180,
          h: 160,
          layout: { name: 'stack' },
        },
      ],
      nodes: [
        cast('upright', 40),
        cast('eighth', 240, 45),
        cast('quarter', 440, 90),
        cast('half', 640, 180),
        cast('tilted', 840, 30),
        {
          id: 'gate',
          label: 'Gate',
          shape: 'diamond',
          x: 40,
          y: 230,
          w: 120,
          h: 80,
          angle: 20,
        },
        {
          id: 'plugged',
          label: 'Plugged',
          shape: 'custom:fixture-plug',
          x: 300,
          y: 240,
          w: 120,
          h: 56,
          angle: 90,
        },
        {
          id: 'glass',
          label: 'Below it',
          shape: 'hourglass',
          x: 600,
          y: 230,
          angle: 35,
        },
        {
          id: 'first',
          label: 'Says 40',
          group: 'pile',
          w: 140,
          h: 48,
          angle: 40,
        },
        { id: 'second', label: 'Second', group: 'pile', w: 140, h: 48 },
        { id: 'lead', label: 'Lead', x: 640, y: 420, ...box },
        { id: 'report', label: 'Report', x: 640, y: 580, ...box, angle: 15 },
        {
          id: 'mirrored',
          label: 'Mirrored',
          shape: 'delay',
          x: 860,
          y: 240,
          ...box,
          flipX: true,
          style: { shadow: 'high' },
        },
        {
          id: 'over',
          label: 'Upside down',
          shape: 'trapezoid',
          x: 860,
          y: 420,
          ...box,
          flipY: true,
        },
        {
          id: 'both',
          label: 'Both ways',
          shape: 'card',
          x: 860,
          y: 580,
          ...box,
          angle: 30,
          flipX: true,
          flipY: true,
          style: { shadow: 'high' },
        },
      ],
      edges: [
        {
          id: 'fixed',
          from: 'gate',
          to: 'plugged',
          fromPort: 'right',
          fromAt: 0.25,
        },
        { id: 'ported', from: 'plugged', to: 'glass', fromPort: 'plug' },
        {
          id: 'manages',
          from: 'lead',
          to: 'report',
          fromHead: 'none',
          toHead: 'none',
        },
        {
          id: 'mirror-side',
          from: 'mirrored',
          to: 'over',
          fromPort: 'left',
          fromAt: 0.25,
        },
      ],
    },
  };
}

/**
 * A sequence diagram a person spaced by hand, one of each: a message given
 * room above it, a message nudged down with the next one taking it back,
 * a lifeline pushed along its row, a header dropped below the top row and
 * one raised above it, a tail set shorter than its last message (drawn
 * down to it) and one set longer. A loop and an activation bar follow the
 * messages they hold. Every output is held to this one document.
 */
export function sequenceFree(): Sample {
  const m = (
    id: string,
    from: string,
    to: string,
    label: string,
    extra: Partial<DiagramEdge> = {}
  ): DiagramEdge => ({ id, from, to, label, variant: 'message', ...extra });
  return {
    name: 'sequence-free',
    sequence: true,
    doc: {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'shop', label: 'Shop', shape: 'lifeline', stem: 40 },
        {
          id: 'pay',
          label: 'Payments',
          shape: 'lifeline',
          room: 80,
          drop: 24,
          style: { color: 'indigo' },
        },
        {
          id: 'bank',
          label: 'Bank',
          shape: 'lifeline',
          drop: -16,
          stem: 520,
          style: { color: 'amber' },
        },
        {
          id: 'busy',
          label: '',
          shape: 'rect',
          lifeline: 'pay',
          messageRange: { from: 1, to: 3 },
        },
        {
          id: 'retry',
          label: 'loop',
          shape: 'fragment',
          guard: 'until it answers',
          messageRange: { from: 2, to: 3 },
        },
      ],
      edges: [
        m('m0', 'shop', 'pay', 'Charge the card'),
        m('m1', 'pay', 'bank', 'Ask for payment', { room: 30 }),
        m('m2', 'bank', 'pay', 'Still working', {
          messageType: 'return',
          room: 12,
        }),
        m('m3', 'pay', 'bank', 'Ask again', { room: -12 }),
        m('m4', 'bank', 'pay', 'Paid', { messageType: 'return', room: 60 }),
        m('m5', 'pay', 'shop', 'Done', { messageType: 'return' }),
      ],
    },
  };
}

/**
 * Labels in several looks, each kind of run used once: a weight, a slant,
 * an underline, a line through, a palette colour and a hex colour, a
 * size by share, another font and a link, on a node's label, a frame's
 * title and an edge's three labels. A label set whole in italic,
 * underlined or struck through by its style is there too, with a run
 * that takes the slant and the line away. An Arabic label has a bold
 * stretch inside a word, whose letters join across both edges, and a
 * node with a link of its own holds a run with another. Every node is
 * placed, so each layout draws the same picture. Every output is held to
 * this document, and `RICH_TEXT_LOSSES` in `scene-words.losses.ts` lists
 * what each does not keep.
 */
export function richText(): Sample {
  const box = { w: 220, h: 72 };
  return {
    name: 'rich-text',
    doc: {
      version: 1,
      kind: 'flowchart',
      groups: [
        {
          id: 'team',
          label: 'Billing team',
          labelRuns: [{ text: 'Billing', fontWeight: 700 }, { text: ' team' }],
          style: { underline: true },
        },
      ],
      nodes: [
        {
          id: 'api',
          label: 'Orders API\nv2 beta',
          labelRuns: [
            { text: 'Orders', fontWeight: 700 },
            { text: ' API\nv2 ' },
            { text: 'beta', italic: true, textColor: '#b45309' },
          ],
          x: 40,
          y: 40,
          ...box,
        },
        {
          id: 'guide',
          label: 'Read the guide, not the old page',
          labelRuns: [
            { text: 'Read the ' },
            {
              text: 'guide',
              underline: true,
              link: 'https://example.com/guide?a=1&b=2',
            },
            { text: ', not the ' },
            { text: 'old page', strikethrough: true, textColor: 'rose' },
          ],
          link: 'https://example.com/node',
          x: 360,
          y: 40,
          ...box,
        },
        {
          id: 'arabic',
          label: 'تطبيق الطلبات',
          labelRuns: [
            { text: 'تط' },
            { text: 'بي', fontWeight: 700 },
            { text: 'ق الطلبات' },
          ],
          x: 40,
          y: 200,
          ...box,
        },
        {
          id: 'sized',
          label: 'Big and Georgia\nnot slanted',
          labelRuns: [
            { text: 'Big', fontScale: 1.5 },
            { text: ' and ' },
            { text: 'Georgia', font: 'Georgia' },
            { text: '\nnot', italic: false },
            { text: ' slanted' },
          ],
          style: { italic: true, strikethrough: true },
          group: 'team',
          x: 380,
          y: 240,
          ...box,
        },
      ],
      edges: [
        {
          id: 'calls',
          from: 'api',
          to: 'guide',
          label: 'see the runbook',
          labelRuns: [
            { text: 'see the ' },
            { text: 'runbook', underline: false, fontWeight: 600 },
          ],
          fromLabel: '1',
          fromLabelRuns: [{ text: '1', fontWeight: 700 }],
          toLabel: '0..*',
          toLabelRuns: [{ text: '0..*', textColor: 'rose' }],
          style: { underline: true },
        },
      ],
    },
  };
}

/** Every sample. */
/**
 * Lines and outlines dashed and dotted: a dotted frame, a dotted node, a
 * dashed node beside them, a node whose dots change nothing because its
 * outline is solid, a dotted line with an arrow and a dashed one. The
 * dotted ones are drawn in the theme's dot pattern, the others as before.
 */
export function dashes(): Sample {
  return {
    name: 'dashes',
    doc: {
      version: 1,
      kind: 'flowchart',
      groups: [
        {
          id: 'later',
          label: 'Planned',
          style: { color: 'violet', dash: true, dashStyle: 'dotted' },
        },
      ],
      nodes: [
        { id: 'now', label: 'Shipped', style: { dash: true } },
        {
          id: 'next',
          label: 'Planned',
          group: 'later',
          style: { color: 'violet', dash: true, dashStyle: 'dotted' },
        },
        {
          id: 'maybe',
          label: 'Solid',
          shape: 'round',
          style: { dashStyle: 'dotted' },
        },
        {
          id: 'idea',
          label: 'Idea',
          shape: 'diamond',
          style: { color: 'amber', dash: true, dashStyle: 'dotted' },
        },
      ],
      edges: [
        {
          id: 'd1',
          from: 'now',
          to: 'next',
          dash: true,
          dashStyle: 'dotted',
          label: 'soon',
        },
        { id: 'd2', from: 'now', to: 'maybe', dash: true },
        {
          id: 'd3',
          from: 'maybe',
          to: 'idea',
          dash: true,
          dashStyle: 'dotted',
          toHead: 'open',
          style: { strokeWidth: 2.4 },
        },
      ],
    },
    columns: 2,
  };
}

/**
 * Lines whose labels sit on a ground of their own (`style.labelFill`): a
 * palette colour whose words take its ink, a dark hex colour whose words
 * turn light, a light one, a translucent one mixed over the frame behind
 * it, a faded line whose backing stays whole, and a line with labels at
 * both ends. One line keeps the theme's backing to show the two side by
 * side.
 */
export function labelFills(): Sample {
  return {
    name: 'label-fills',
    doc: {
      version: 1,
      kind: 'flowchart',
      direction: 'LR',
      groups: [
        {
          id: 'zone',
          label: 'Under a frame',
          style: { color: 'sky' },
        },
      ],
      nodes: [
        { id: 'a', label: 'Order' },
        { id: 'b', label: 'Pay' },
        { id: 'c', label: 'Pack' },
        { id: 'd', label: 'Ship', group: 'zone' },
        { id: 'e', label: 'Track', group: 'zone' },
      ],
      edges: [
        {
          id: 'own',
          from: 'a',
          to: 'b',
          label: 'card',
          style: { labelFill: 'amber' },
        },
        {
          id: 'dark',
          from: 'b',
          to: 'c',
          label: 'paid',
          style: { labelFill: '#1e293b' },
        },
        {
          id: 'light',
          from: 'a',
          to: 'c',
          label: 'cash',
          style: { labelFill: '#fde68a', opacity: 0.5 },
        },
        {
          id: 'through',
          from: 'd',
          to: 'e',
          label: 'scanned',
          style: { labelFill: '#1e3a8acc' },
        },
        {
          id: 'ends',
          from: 'c',
          to: 'd',
          fromLabel: 'one',
          toLabel: 'many',
          label: 'boxes',
          style: { labelFill: 'violet' },
        },
        { id: 'theme', from: 'b', to: 'e', label: 'plain' },
      ],
    },
  };
}

/**
 * Fills that fade from one colour to another (`style.gradient`): palette
 * colours both ways, a node with no fill of its own fading from its soft
 * tint, light and dark hex colours whose words take the ink that reads on
 * both, one from light to dark, a mirrored node whose gradient mirrors
 * with it, a turned one, a frame fading across with a line's label over
 * it, and a node with a gradient and a text colour of its own.
 */
export function gradients(): Sample {
  return {
    name: 'gradients',
    doc: {
      version: 1,
      kind: 'flowchart',
      direction: 'LR',
      groups: [
        {
          id: 'zone',
          label: 'Fading frame',
          style: {
            fill: 'amber',
            gradient: 'rose',
            gradientDirection: 'right',
          },
        },
      ],
      nodes: [
        {
          id: 'sky',
          label: 'Sky to violet',
          style: { fill: 'sky', gradient: 'violet' },
        },
        {
          id: 'tint',
          label: 'From its tint',
          shape: 'round',
          style: {
            color: 'emerald',
            gradient: 'teal',
            gradientDirection: 'top',
          },
        },
        {
          id: 'night',
          label: 'Night',
          style: {
            fill: '#1e293b',
            gradient: '#0f172a',
            gradientDirection: 'left',
          },
        },
        {
          id: 'dusk',
          label: 'Light to dark',
          shape: 'diamond',
          style: { fill: '#fde68a', gradient: '#1e293b' },
        },
        {
          id: 'mirror',
          label: 'Mirrored',
          shape: 'delay',
          flipX: true,
          style: {
            fill: 'indigo',
            gradient: 'sky',
            gradientDirection: 'right',
          },
        },
        {
          id: 'turned',
          label: 'Turned',
          angle: 30,
          style: {
            fill: 'rose',
            gradient: 'amber',
            gradientDirection: 'right',
          },
        },
        { id: 'in', label: 'Inside', group: 'zone' },
        { id: 'out', label: 'Across', group: 'zone' },
        {
          id: 'own',
          label: 'Own ink',
          style: { fill: 'teal', gradient: 'emerald', textColor: '#ffffff' },
        },
      ],
      edges: [
        { id: 'e1', from: 'sky', to: 'tint' },
        { id: 'e2', from: 'tint', to: 'night' },
        { id: 'e3', from: 'night', to: 'dusk' },
        { id: 'e4', from: 'dusk', to: 'mirror' },
        { id: 'e5', from: 'mirror', to: 'turned' },
        { id: 'e6', from: 'in', to: 'out', label: 'over the fade' },
        { id: 'e7', from: 'turned', to: 'in' },
        { id: 'e8', from: 'out', to: 'own' },
      ],
    },
  };
}

/**
 * Lines that jump the lines painted before them (`style.jumps`): an arc,
 * a gap, one arc over two lines close together, and a line painted first
 * that asks for arcs, which the line crossing it later does not draw. The
 * theme draws no jumps, so a line that says nothing crosses straight.
 */
export function lineJumps(): Sample {
  const box = (id: string, x: number, y: number, h = 40): DiagramNode => ({
    id,
    ...(h === 40 && { label: id.toUpperCase() }),
    x,
    y,
    w: 80,
    h,
  });
  const at = (dx: number, id: string): DiagramNode[] => [
    box(`${id}w`, dx, 100),
    box(`${id}e`, dx + 300, 100),
    box(`${id}n`, dx + 150, 0),
    box(`${id}s`, dx + 150, 240),
  ];
  return {
    name: 'line-jumps',
    doc: {
      version: 1,
      kind: 'flowchart',
      nodes: [
        ...at(0, 'a'),
        ...at(420, 'g'),
        box('tw', 840, 93, 14),
        box('bw', 840, 108, 14),
        box('te', 1140, 93, 14),
        box('be', 1140, 108, 14),
        box('mn', 990, 0),
        box('ms', 990, 240),
        ...at(1260, 'f'),
      ],
      edges: [
        { id: 'a1', from: 'aw', to: 'ae' },
        { id: 'a2', from: 'an', to: 'as', style: { jumps: 'arc' } },
        { id: 'g1', from: 'gw', to: 'ge' },
        {
          id: 'g2',
          from: 'gn',
          to: 'gs',
          style: { jumps: 'gap', color: 'teal' },
        },
        { id: 'm1', from: 'tw', to: 'te', toHead: 'none' },
        { id: 'm2', from: 'bw', to: 'be', toHead: 'none' },
        { id: 'm3', from: 'mn', to: 'ms', style: { jumps: 'arc' } },
        { id: 'f1', from: 'fw', to: 'fe', style: { jumps: 'arc' } },
        { id: 'f2', from: 'fn', to: 'fs' },
      ],
    },
  };
}

export function samples(): Sample[] {
  return [
    shapes(),
    arrowheads(),
    labels(),
    classAndEr(),
    groups(),
    routing(),
    fills(),
    messages(),
    rightToLeft(),
    icons(),
    hostIcons(),
    actorHeads(),
    sceneWords(),
    hostShapes(),
    rotated(),
    sequenceFree(),
    richText(),
    dashes(),
    labelFills(),
    gradients(),
    lineJumps(),
  ];
}
