// The editor's default templates, in English and in Arabic: small starting
// points of each kind of diagram the editor draws, a handful of elements
// with words to replace. A module of its own, so a host that gives its own
// list, or none, bundles none of them.

// A template whose kind Mermaid has a type for carries `notation`, the
// type a document read from Mermaid is given, with the ids and fields that
// reader gives, so a fresh template is written back to Mermaid as its own
// type. Readers set `notation` and nothing else does; a template is a
// stored document that plays the part of one that was read, so setting it
// here is right.

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import type { EditorTemplate } from '@/components/editor/template-dialog';

/** Every word the templates hold, in one language. */
interface TemplateWords {
  /** Whether the language reads from the right: diagrams that flow
   *  across then flow right to left. */
  readonly rtl: boolean;
  /** Each template's name and line, by its id. */
  readonly about: Readonly<
    Record<TemplateId, { readonly name: string; readonly description: string }>
  >;
  readonly start: string;
  readonly end: string;
  readonly step: string;
  readonly decision: string;
  readonly yes: string;
  readonly no: string;
  readonly board: string;
  readonly todo: string;
  readonly doing: string;
  readonly done: string;
  readonly task: string;
  readonly idea: string;
  readonly topic: string;
  readonly client: string;
  readonly service: string;
  readonly store: string;
  readonly request: string;
  readonly query: string;
  readonly result: string;
  readonly reply: string;
  readonly lead: string;
  readonly manager: string;
  readonly member: string;
  readonly role: (n: number) => string;
  readonly entity: (n: number) => string;
  readonly name: string;
  /** A table's own key, and the key that names another table's row. */
  readonly key: string;
  readonly keyOf: (n: number) => string;
  readonly base: string;
  readonly child: (n: number) => string;
  readonly field: string;
  readonly method: string;
  readonly action: string;
  readonly stage: (n: number) => string;
  readonly touchpoint: string;
  readonly timeline: string;
  readonly period: (n: number) => string;
  readonly event: string;
  readonly user: string;
  readonly firewall: string;
  readonly router: string;
  readonly server: string;
  readonly database: string;
  readonly person: string;
  readonly webApp: string;
  readonly api: string;
  readonly external: string;
  readonly uses: string;
  readonly calls: string;
  readonly reads: string;
  readonly sends: string;
}

const IDS = [
  'flowchart',
  'kanban',
  'mindmap',
  'sequence',
  'org',
  'swimlane',
  'erd',
  'class',
  'activity',
  'journey',
  'timeline',
  'network',
  'c4',
] as const;
type TemplateId = (typeof IDS)[number];

const EN: TemplateWords = {
  rtl: false,
  about: {
    flowchart: {
      name: 'Flowchart',
      description: 'Steps and a decision, from start to end.',
    },
    kanban: {
      name: 'Kanban board',
      description: 'Columns of cards for work as it moves along.',
    },
    mindmap: {
      name: 'Mind map',
      description: 'Topics branching out from one idea.',
    },
    sequence: {
      name: 'Sequence diagram',
      description: 'Messages between parts of a system, in time order.',
    },
    org: {
      name: 'Org chart',
      description: 'Who leads whom, as a tree from the top.',
    },
    swimlane: {
      name: 'Swimlane',
      description: 'A process in lanes, one lane for each role.',
    },
    erd: {
      name: 'Entity diagram',
      description: 'Tables, their fields and how they relate.',
    },
    class: {
      name: 'Class diagram',
      description: 'Classes, their members and how they relate, in UML.',
    },
    activity: {
      name: 'Activity diagram',
      description: 'Actions with a start, a fork, a join and an end.',
    },
    journey: {
      name: 'User journey',
      description: 'The stages a person goes through and how each feels.',
    },
    timeline: {
      name: 'Timeline',
      description: 'Periods in order, each with its events.',
    },
    network: {
      name: 'Network diagram',
      description: 'Devices and servers and how they connect.',
    },
    c4: {
      name: 'C4 containers',
      description: 'A person, the containers of a system and what each uses.',
    },
  },
  start: 'Start',
  end: 'End',
  step: 'Step',
  decision: 'Decision?',
  yes: 'yes',
  no: 'no',
  board: 'Board',
  todo: 'To do',
  doing: 'Doing',
  done: 'Done',
  task: 'A task',
  idea: 'Main idea',
  topic: 'Topic',
  client: 'Client',
  service: 'Service',
  store: 'Store',
  request: 'Request',
  query: 'Query',
  result: 'Result',
  reply: 'Reply',
  lead: 'Lead',
  manager: 'Manager',
  member: 'Team member',
  role: n => `Role ${n}`,
  entity: n => `entity_${n}`,
  name: 'name',
  key: 'id',
  keyOf: n => `entity_${n}_id`,
  base: 'Base',
  child: n => `Child${n}`,
  field: 'field',
  method: 'method',
  action: 'Action',
  stage: n => `Stage ${n}`,
  touchpoint: 'Touchpoint',
  timeline: 'Timeline',
  period: n => `Period ${n}`,
  event: 'Event',
  user: 'User',
  firewall: 'Firewall',
  router: 'Router',
  server: 'Server',
  database: 'Database',
  person: 'Person',
  webApp: 'Web app',
  api: 'API',
  external: 'External system',
  uses: 'Uses',
  calls: 'Calls',
  reads: 'Reads and writes',
  sends: 'Sends to',
};

const AR: TemplateWords = {
  rtl: true,
  about: {
    flowchart: {
      name: 'مخطط انسيابي',
      description: 'خطوات وقرار، من البداية إلى النهاية.',
    },
    kanban: {
      name: 'لوحة كانبان',
      description: 'أعمدة من البطاقات لعمل يتقدّم.',
    },
    mindmap: {
      name: 'خريطة ذهنية',
      description: 'مواضيع تتفرّع من فكرة واحدة.',
    },
    sequence: {
      name: 'مخطط تسلسل',
      description: 'رسائل بين أجزاء نظام، بترتيب وقوعها.',
    },
    org: {
      name: 'هيكل تنظيمي',
      description: 'من يقود من، شجرةً من الأعلى.',
    },
    swimlane: {
      name: 'مخطط مسارات',
      description: 'عملية في مسارات، مسار لكل دور.',
    },
    erd: {
      name: 'مخطط كيانات',
      description: 'جداول وحقولها والعلاقات بينها.',
    },
    class: {
      name: 'مخطط أصناف',
      description: 'أصناف وأعضاؤها والعلاقات بينها، بلغة UML.',
    },
    activity: {
      name: 'مخطط أنشطة',
      description: 'أنشطة لها بداية وتفرّع والتقاء ونهاية.',
    },
    journey: {
      name: 'رحلة المستخدم',
      description: 'المراحل التي يمر بها شخص وشعوره في كل منها.',
    },
    timeline: {
      name: 'خط زمني',
      description: 'فترات بالترتيب، لكل منها أحداثها.',
    },
    network: {
      name: 'مخطط شبكة',
      description: 'أجهزة وخوادم وكيف تتصل.',
    },
    c4: {
      name: 'حاويات C4',
      description: 'شخص وحاويات نظام وما يستخدمه كل منها.',
    },
  },
  start: 'البداية',
  end: 'النهاية',
  step: 'خطوة',
  decision: 'قرار؟',
  yes: 'نعم',
  no: 'لا',
  board: 'اللوحة',
  todo: 'للتنفيذ',
  doing: 'قيد العمل',
  done: 'منجز',
  task: 'مهمة',
  idea: 'الفكرة الرئيسية',
  topic: 'موضوع',
  client: 'العميل',
  service: 'الخدمة',
  store: 'المخزن',
  request: 'طلب',
  query: 'استعلام',
  result: 'نتيجة',
  reply: 'رد',
  lead: 'القائد',
  manager: 'مدير',
  member: 'عضو الفريق',
  role: n => `الدور ${n.toLocaleString('ar')}`,
  entity: n => `كيان_${n.toLocaleString('ar')}`,
  name: 'الاسم',
  key: 'المعرّف',
  keyOf: n => `معرّف_الكيان_${n.toLocaleString('ar')}`,
  base: 'الأساس',
  child: n => `فرع${n.toLocaleString('ar')}`,
  field: 'حقل',
  method: 'دالة',
  action: 'نشاط',
  stage: n => `المرحلة ${n.toLocaleString('ar')}`,
  touchpoint: 'نقطة تواصل',
  timeline: 'خط زمني',
  period: n => `الفترة ${n.toLocaleString('ar')}`,
  event: 'حدث',
  user: 'المستخدم',
  firewall: 'جدار الحماية',
  router: 'الموجّه',
  server: 'الخادم',
  database: 'قاعدة البيانات',
  person: 'شخص',
  webApp: 'تطبيق الويب',
  api: 'الواجهة البرمجية',
  external: 'نظام خارجي',
  uses: 'يستخدم',
  calls: 'يستدعي',
  reads: 'يقرأ ويكتب',
  sends: 'يرسل إلى',
};

/** A plain line with a solid head. */
function line(
  id: string,
  from: string,
  to: string,
  more: Partial<DiagramEdge> = {}
): DiagramEdge {
  return { id, from, to, toHead: 'solid', ...more };
}

/** Across, the way the language reads. */
function across(w: TemplateWords): 'LR' | 'RL' {
  return w.rtl ? 'RL' : 'LR';
}

/** A document placed by hand, turned to read from the right: each box
 *  mirrored across the drawing, and the sides lines leave and meet by
 *  swapped. */
function mirrored(doc: DiagramDoc): DiagramDoc {
  const boxes = [...doc.nodes, ...(doc.groups ?? [])];
  const right = Math.max(...boxes.map(b => (b.x ?? 0) + (b.w ?? 0)));
  const flip = <T extends { x?: number; w?: number }>(b: T): T =>
    b.x === undefined ? b : { ...b, x: right - b.x - (b.w ?? 0) };
  const side = (s: DiagramEdge['fromPort']) =>
    s === 'left' ? 'right' : s === 'right' ? 'left' : s;
  return {
    ...doc,
    nodes: doc.nodes.map(flip),
    ...(doc.groups ? { groups: doc.groups.map(flip) } : {}),
    edges: doc.edges.map(e => ({
      ...e,
      ...(e.fromPort ? { fromPort: side(e.fromPort) } : {}),
      ...(e.toPort ? { toPort: side(e.toPort) } : {}),
    })),
  };
}

function flowchart(w: TemplateWords): DiagramDoc {
  const node = (
    id: string,
    label: string,
    shape: DiagramNode['shape'],
    color: NonNullable<DiagramNode['style']>['color']
  ): DiagramNode => ({ id, label, shape, style: { color } });
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'TB',
    nodes: [
      node('start', w.start, 'stadium', 'slate'),
      node('step1', w.step, 'rect', 'teal'),
      node('decision', w.decision, 'diamond', 'amber'),
      node('step2', w.step, 'rect', 'indigo'),
      node('step3', w.step, 'rect', 'rose'),
      node('finish', w.end, 'stadium', 'slate'),
    ],
    edges: [
      line('e1', 'start', 'step1'),
      line('e2', 'step1', 'decision'),
      line('e3', 'decision', 'step2', { label: w.yes }),
      line('e4', 'decision', 'step3', { label: w.no }),
      line('e5', 'step2', 'finish'),
      line('e6', 'step3', 'finish'),
    ],
  };
}

/* A board as the Mermaid kanban reader makes one: a group that is not
   drawn stacking its columns across, each column a frame stacking its
   cards down, and every card's words on the left. Three cards wait in the
   first column, one is under way and none is done yet. The cards are 180
   wide, narrower than the reader's 240, so the board's picture in the
   template dialog is not a thin strip; a card added to a column takes its
   neighbours' width. */
function kanban(w: TemplateWords): DiagramDoc {
  const card = (id: string, column: string): DiagramNode => ({
    id,
    w: 180,
    label: w.task,
    group: column,
    style: { align: w.rtl ? 'right' : 'left' },
  });
  return {
    version: 1,
    kind: 'free',
    ...(w.rtl ? { direction: 'RL' as const } : {}),
    nodes: [
      card('card1', 'todo'),
      card('card2', 'todo'),
      card('card3', 'todo'),
      card('card4', 'doing'),
    ],
    edges: [],
    groups: [
      {
        id: 'board',
        name: w.board,
        frame: false,
        layout: { name: 'stack', axis: 'across', gap: 32 },
      },
      { id: 'todo', group: 'board', label: w.todo, layout: { name: 'stack' } },
      {
        id: 'doing',
        group: 'board',
        label: w.doing,
        layout: { name: 'stack' },
      },
      { id: 'done', group: 'board', label: w.done, layout: { name: 'stack' } },
    ],
    notation: { name: 'mermaid', type: 'kanban' },
  };
}

/* As the Mermaid mind map reader makes one, with six topics, three on
   each side. */
function mindmap(w: TemplateWords): DiagramDoc {
  const topics = [1, 2, 3, 4, 5, 6].map(n => ({
    id: `node:${n}`,
    label: w.topic,
  }));
  return {
    version: 1,
    kind: 'mindmap',
    nodes: [{ id: 'root', label: w.idea, shape: 'circle' }, ...topics],
    edges: topics.map((t, n) => ({
      id: `link:${n}`,
      from: 'root',
      to: t.id,
      toHead: 'none',
    })),
    notation: { name: 'mermaid', type: 'mindmap' },
  };
}

/* As the Mermaid sequence reader makes one. */
function sequence(w: TemplateWords): DiagramDoc {
  const message = (
    n: number,
    from: string,
    to: string,
    label: string,
    reply: boolean
  ): DiagramEdge => ({
    id: `message:${n}`,
    from,
    to,
    label,
    variant: 'message',
    messageType: reply ? 'return' : 'sync',
    ...(reply ? { toHead: 'solid' as const } : {}),
  });
  return {
    version: 1,
    kind: 'sequence',
    ...(w.rtl ? { direction: 'RL' as const } : {}),
    nodes: [
      { id: 'client', label: w.client, shape: 'lifeline' },
      { id: 'service', label: w.service, shape: 'lifeline' },
      { id: 'store', label: w.store, shape: 'lifeline' },
    ],
    edges: [
      message(0, 'client', 'service', w.request, false),
      message(1, 'service', 'store', w.query, false),
      message(2, 'store', 'service', w.result, true),
      message(3, 'service', 'client', w.reply, true),
    ],
    notation: { name: 'mermaid', type: 'sequence' },
  };
}

/* An org chart is a tree of boxes from the top: a document of kind `org`
   whose every box has one line into it is laid out as a tree. */
function org(w: TemplateWords): DiagramDoc {
  const box = (
    id: string,
    label: string,
    color: NonNullable<DiagramNode['style']>['color']
  ): DiagramNode => ({ id, label, shape: 'rect', style: { color } });
  return {
    version: 1,
    kind: 'org',
    direction: 'TB',
    nodes: [
      box('lead', w.lead, 'indigo'),
      box('manager1', w.manager, 'teal'),
      box('manager2', w.manager, 'teal'),
      box('member1', w.member, 'sky'),
      box('member2', w.member, 'sky'),
      box('member3', w.member, 'sky'),
    ],
    edges: [
      line('e1', 'lead', 'manager1', { toHead: 'none' }),
      line('e2', 'lead', 'manager2', { toHead: 'none' }),
      line('e3', 'manager1', 'member1', { toHead: 'none' }),
      line('e4', 'manager1', 'member2', { toHead: 'none' }),
      line('e5', 'manager2', 'member3', { toHead: 'none' }),
    ],
  };
}

/* The corpus swimlane, shortened: three lanes as frames placed one under
   the other, the steps placed in them by hand. */
function swimlane(w: TemplateWords): DiagramDoc {
  const step = (
    id: string,
    label: string,
    x: number,
    y: number,
    lane: string,
    shape: DiagramNode['shape'] = 'round'
  ): DiagramNode => ({
    id,
    label,
    shape,
    x,
    y,
    w: 130,
    h: shape === 'diamond' ? 78 : 56,
    group: lane,
  });
  const lane = (n: number, color: 'indigo' | 'teal' | 'amber') => ({
    id: `lane${n}`,
    label: w.role(n),
    x: 0,
    y: (n - 1) * 148,
    w: 740,
    h: 148,
    style: { color },
  });
  const doc: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    direction: 'LR',
    nodes: [
      step('s1', w.start, 26, 46, 'lane1', 'stadium'),
      step('s2', w.step, 194, 194, 'lane2'),
      step('s3', w.decision, 362, 183, 'lane2', 'diamond'),
      step('s4', w.step, 530, 342, 'lane3'),
      step('s5', w.end, 584, 46, 'lane1', 'stadium'),
    ],
    edges: [
      line('e1', 's1', 's2', { fromPort: 'right', toPort: 'left' }),
      line('e2', 's2', 's3', { fromPort: 'right', toPort: 'left' }),
      line('e3', 's3', 's4', {
        fromPort: 'right',
        toPort: 'left',
        label: w.yes,
      }),
      line('e4', 's3', 's5', {
        fromPort: 'right',
        toPort: 'left',
        label: w.no,
      }),
    ],
    groups: [lane(1, 'indigo'), lane(2, 'teal'), lane(3, 'amber')],
  };
  return w.rtl ? mirrored({ ...doc, direction: 'RL' }) : doc;
}

/* Rows of a table as the Mermaid entity reader writes them: the key, the
   name and the type each in a column of its own, every column as wide as
   its widest cell and two spaces from the next, so the columns line up
   in every row. */
function tableRows(rows: readonly (readonly [string, string, string])[]) {
  const widths = [0, 1].map(c => Math.max(...rows.map(r => r[c].length)));
  return rows.map(r =>
    [r[0].padEnd(widths[0] ?? 0), r[1].padEnd(widths[1] ?? 0), r[2]].join('  ')
  );
}

/* The corpus entity diagram, with neutral words, as the Mermaid entity
   reader makes one: two tables that each name a row of the first, each
   relation one to zero or more, drawn with its crow's feet. */
function erd(w: TemplateWords): DiagramDoc {
  const table = (
    n: number,
    rows: (readonly [string, string, string])[],
    color: 'emerald' | 'amber' | 'indigo'
  ): DiagramNode => ({
    id: `entity${n}`,
    label: w.entity(n),
    style: { color },
    compartments: [tableRows(rows)],
  });
  const relation = (n: number, to: string): DiagramEdge => ({
    id: `link:${n}`,
    from: 'entity1',
    to,
    fromHead: 'one',
    toHead: 'zeroOrMany',
  });
  return {
    version: 1,
    kind: 'er',
    direction: across(w),
    nodes: [
      table(
        1,
        [
          ['PK', w.key, 'int'],
          ['', w.name, 'text'],
        ],
        'emerald'
      ),
      table(
        2,
        [
          ['PK', w.key, 'int'],
          ['FK', w.keyOf(1), 'int'],
          ['', w.name, 'text'],
        ],
        'amber'
      ),
      table(
        3,
        [
          ['PK', w.key, 'int'],
          ['FK', w.keyOf(1), 'int'],
        ],
        'indigo'
      ),
    ],
    edges: [relation(0, 'entity2'), relation(1, 'entity3')],
    notation: { name: 'mermaid', type: 'er' },
  };
}

/* The corpus class diagram, with neutral words, as the Mermaid class
   reader makes one: a base class and two that inherit from it, the
   triangle at the base. */
function classes(w: TemplateWords): DiagramDoc {
  const cls = (
    id: string,
    label: string,
    color: 'indigo' | 'teal' | 'emerald'
  ): DiagramNode => ({
    id,
    label,
    style: { color },
    compartments: [[`- ${w.field}: type`], [`+ ${w.method}(): void`]],
  });
  const inherits = (n: number, to: string): DiagramEdge => ({
    id: `link:${n}`,
    from: 'base',
    to,
    fromHead: 'triangle',
    toHead: 'none',
  });
  return {
    version: 1,
    kind: 'class',
    direction: 'TB',
    nodes: [
      cls('base', w.base, 'indigo'),
      cls('child1', w.child(1), 'teal'),
      cls('child2', w.child(2), 'emerald'),
    ],
    edges: [inherits(0, 'child1'), inherits(1, 'child2')],
    notation: { name: 'mermaid', type: 'class' },
  };
}

/* The corpus activity diagram, shortened, as the Mermaid state reader
   makes one: a start, an action, a fork into two actions, a join and an
   end, the fork and join as bars. */
function activity(w: TemplateWords): DiagramDoc {
  const action = (id: string): DiagramNode => ({
    id,
    label: w.action,
    shape: 'round',
    style: { color: 'teal' },
  });
  // The bars keep the shape's own size, wider than the reader's, so the
  // two branches leave the fork and meet the join side by side.
  const bar = (id: string): DiagramNode => ({ id, shape: 'bar' });
  const steps: [string, string][] = [
    ['start:', 'act1'],
    ['act1', 'fork'],
    ['fork', 'act2'],
    ['fork', 'act3'],
    ['act2', 'join'],
    ['act3', 'join'],
    ['join', 'end:'],
  ];
  return {
    version: 1,
    kind: 'state',
    direction: 'TB',
    nodes: [
      bar('fork'),
      bar('join'),
      { id: 'start:', shape: 'initial', w: 20, h: 20 },
      action('act1'),
      action('act2'),
      action('act3'),
      { id: 'end:', shape: 'final', w: 24, h: 24 },
    ],
    // Every line leaves downwards and arrives from above, so the branches
    // run straight down beside each other.
    edges: steps.map(([from, to], n) => ({
      id: `link:${n}`,
      from,
      to,
      fromPort: 'bottom',
      toPort: 'top',
    })),
    notation: { name: 'mermaid', type: 'state' },
  };
}

/* As the Mermaid journey reader makes one, shortened to three stages:
   each stage a section over one touchpoint, the touchpoint's card giving
   its score out of five and who takes part, coloured by the score. */
function journey(w: TemplateWords): DiagramDoc {
  const scores = [4, 2, 5] as const;
  const colors = { 2: 'amber', 4: 'teal', 5: 'emerald' } as const;
  const stages = [0, 1, 2];
  const nodes = stages.flatMap((c): DiagramNode[] => [
    { id: `section:${c}`, label: w.stage(c + 1), shape: 'stadium' },
    {
      id: `task:${c}`,
      label: `${w.touchpoint}\n${scores[c]}/5\n${w.user}`,
      shape: 'rect',
      style: { color: colors[scores[c] as 2 | 4 | 5] },
    },
  ]);
  return {
    version: 1,
    kind: 'free',
    layout: 'tree',
    nodes: w.rtl
      ? nodes.map(
          fromTheRight(stages.length, TREE_STEP, TREE_ROW, id => [
            Number(id.split(':')[1]),
            id.startsWith('task') ? 1 : 0,
          ])
        )
      : nodes,
    edges: stages.map(c => ({
      id: `link:task:${c}`,
      from: `section:${c}`,
      to: `task:${c}`,
      toHead: 'none',
    })),
    notation: { name: 'mermaid', type: 'journey' },
  };
}

/* The tree layout sets roots side by side from the left in every
   direction it has (one that runs right to left turns the tree on its
   side), so a timeline or a journey that reads from the right is placed
   by hand: the places that layout gives, mirrored. `at` gives each node's
   column, counted from the first, and row; the columns are `step` apart
   and the rows `rowHeight`. */
function fromTheRight(
  columns: number,
  step: number,
  rowHeight: number,
  at: (id: string) => readonly [number, number]
): (n: DiagramNode) => DiagramNode {
  return n => {
    const [column, row] = at(n.id);
    return { ...n, x: (columns - 1 - column) * step, y: row * rowHeight };
  };
}

/* How far apart the tree layout sets the roots of a timeline or a
   journey, and its rows, for the default theme's 138 wide boxes; a
   timeline's title stands a column before its first period. */
const TREE_STEP = 202;
const TREE_ROW = 100;

/* As the Mermaid timeline reader makes one. */
function timeline(w: TemplateWords): DiagramDoc {
  const colors = ['teal', 'indigo', 'amber'] as const;
  const periods = [0, 1, 2];
  const title: DiagramNode = {
    id: 'title',
    label: w.timeline,
    shape: 'text',
    style: { fontWeight: 600, fontSize: 20 },
  };
  // Periods stay in their order in both languages, since that order is
  // what a timeline means and what its Mermaid is written in. Each has
  // two events, chained under it as the reader chains them.
  const drawn = periods.flatMap((n): DiagramNode[] => [
    {
      id: `period:${n}`,
      label: w.period(n + 1),
      shape: 'rect',
      style: { color: colors[n] },
    },
    ...[0, 1].map(
      (k): DiagramNode => ({
        id: `event:${n * 2 + k}`,
        label: w.event,
        shape: 'round',
        style: { color: colors[n] },
      })
    ),
  ]);
  // Each event hangs under the one before it, the first under its period.
  const link = (from: string, to: string): DiagramEdge => ({
    id: `link:${to}`,
    from,
    to,
    toHead: 'none',
    dash: true,
  });
  return {
    version: 1,
    kind: 'free',
    layout: 'tree',
    nodes: w.rtl
      ? [title, ...drawn].map(
          fromTheRight(periods.length, TREE_STEP, TREE_ROW, id => {
            if (id === 'title') return [-1, 0];
            const i = Number(id.split(':')[1]);
            return id.startsWith('period')
              ? [i, 0]
              : [Math.floor(i / 2), (i % 2) + 1];
          })
        )
      : [title, ...drawn],
    edges: periods.flatMap(n => [
      link(`period:${n}`, `event:${n * 2}`),
      link(`event:${n * 2}`, `event:${n * 2 + 1}`),
    ]),
    notation: { name: 'mermaid', type: 'timeline' },
  };
}

/* The corpus network, shortened and placed by hand in two rows, so the
   chain turns back under itself. Its boxes name the built-in icons. */
function network(w: TemplateWords): DiagramDoc {
  const device = (
    id: string,
    label: string,
    icon: string,
    color: NonNullable<DiagramNode['style']>['color'],
    column: number,
    row: number
  ): DiagramNode => ({
    id,
    label,
    shape: 'rect',
    icon,
    style: { color },
    x: column * 202,
    y: row * 152,
    w: 138,
    h: 72,
  });
  const doc: DiagramDoc = {
    version: 1,
    kind: 'network',
    direction: 'LR',
    nodes: [
      device('user', w.user, 'user', 'slate', 0, 0),
      device('firewall', w.firewall, 'firewall', 'rose', 1, 0),
      device('router', w.router, 'router', 'indigo', 2, 0),
      device('server', w.server, 'server', 'teal', 2, 1),
      device('database', w.database, 'database', 'amber', 1, 1),
    ],
    edges: [
      line('e1', 'user', 'firewall', { toHead: 'none' }),
      line('e2', 'firewall', 'router', { toHead: 'none' }),
      line('e3', 'router', 'server', {
        toHead: 'none',
        fromPort: 'bottom',
        toPort: 'top',
      }),
      line('e4', 'server', 'database', {
        toHead: 'none',
        fromPort: 'left',
        toPort: 'right',
      }),
    ],
  };
  return w.rtl ? mirrored({ ...doc, direction: 'RL' }) : doc;
}

/* The corpus C4 containers, with neutral words, as the Mermaid C4 reader
   makes them: each element's C4 type as its stereotype, the database a
   cylinder, the person with the user icon and the external system in
   slate, every relation a line with its words. The document is one that
   was read from a C4 container diagram, so it carries that notation and
   is written back as one. */
function c4(w: TemplateWords): DiagramDoc {
  const element = (
    id: string,
    label: string,
    stereotype: string,
    more: Partial<DiagramNode> = {}
  ): DiagramNode => ({ id, label, stereotype, ...more });
  const relation = (
    n: number,
    from: string,
    to: string,
    label: string
  ): DiagramEdge => ({ id: `link:${n}`, from, to, label });
  return {
    version: 1,
    nodes: [
      element('person', w.person, 'person', { icon: 'user' }),
      element('web', w.webApp, 'container', { style: { color: 'teal' } }),
      element('api', w.api, 'container', { style: { color: 'indigo' } }),
      element('db', w.database, 'container_db', {
        shape: 'cylinder',
        style: { color: 'amber' },
      }),
      element('external', w.external, 'external_system', {
        style: { color: 'slate' },
      }),
    ],
    edges: [
      relation(0, 'person', 'web', w.uses),
      relation(1, 'web', 'api', w.calls),
      relation(2, 'api', 'db', w.reads),
      relation(3, 'api', 'external', w.sends),
    ],
    notation: { name: 'mermaid', type: 'c4', variant: 'C4Container' },
  };
}

const MAKERS: Readonly<Record<TemplateId, (w: TemplateWords) => DiagramDoc>> = {
  flowchart,
  kanban,
  mindmap,
  sequence,
  org,
  swimlane,
  erd,
  class: classes,
  activity,
  journey,
  timeline,
  network,
  c4,
};

function templatesIn(w: TemplateWords): readonly EditorTemplate[] {
  return IDS.map(id => ({
    id,
    name: w.about[id].name,
    description: w.about[id].description,
    doc: MAKERS[id](w),
  }));
}

/** The editor's default templates in English: a flowchart, a kanban
 *  board, a mind map, a sequence diagram, an org chart, a swimlane, an
 *  entity diagram, a class diagram, an activity diagram, a user journey,
 *  a timeline, a network diagram and C4 containers. The registry's
 *  `Editor` offers them unless given `templates` of the host's own. */
export const DEFAULT_TEMPLATES: readonly EditorTemplate[] = templatesIn(EN);

/** The same templates in Arabic, their words and names Arabic, and those
 *  that flow across reading from the right, for a page that gives the
 *  editor its Arabic words. */
export const DEFAULT_TEMPLATES_AR: readonly EditorTemplate[] = templatesIn(AR);
