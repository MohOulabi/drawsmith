// Every diagram the page draws, as the text or document it is drawn from,
// in English and in Arabic. They tell one small story (a shop and its
// refunds), so each section shows the engine on the same kind of material.
// The names and numbers in them are made up for the page.

import type { DiagramDoc, PaletteKey } from '@drawsmith/core';
import type { Lang } from './copy';

/** The model's reply on the first screen: prose, then the diagram in a
 *  fence, as a chat reply carries it. */
export interface Reply {
  /** The sentence before the fence. */
  prose: string;
  /** The Mermaid inside the fence. */
  mermaid: string;
  /** The node a person corrects once the reply has arrived, and the label
   *  they give it. */
  fix: { id: string; label: string };
}

export const REPLY: Record<Lang, Reply> = {
  en: {
    prose: 'Here is the refund flow as you described it:',
    mermaid: `flowchart LR
  ask([Refund requested]) --> found{Order found?}
  found -->|no| number[Ask for the order number]
  found -->|yes| window{Within 30 days?}
  window -->|yes| card[Refund to card]
  window -->|no| agent[Hand to an agent]
  card --> receipt([Send the receipt])`,
    fix: { id: 'agent', label: 'Offer store credit' },
  },
  ar: {
    prose: 'هذا مسار الاسترداد كما وصفته:',
    mermaid: `flowchart RL
  ask([طلب استرداد]) --> found{هل الطلب موجود؟}
  found -->|لا| number[اطلب رقم الطلب]
  found -->|نعم| window{خلال ٣٠ يومًا؟}
  window -->|نعم| card[أعد المبلغ إلى البطاقة]
  window -->|لا| agent[حوّل إلى موظف]
  card --> receipt([أرسل الإيصال])`,
    fix: { id: 'agent', label: 'اعرض رصيدًا في المتجر' },
  },
};

/** The reply as a narrow screen gets it: the same flow, top to bottom,
 *  so its boxes are not drawn too small to read. */
export function replyFor(lang: Lang, narrow: boolean): Reply {
  const reply = REPLY[lang];
  if (!narrow) return reply;
  return {
    ...reply,
    mermaid: reply.mermaid.replace(/^flowchart (LR|RL)/, 'flowchart TD'),
  };
}

/** The whole reply as the model sends it: prose, a fence, the diagram. */
export function replyText(reply: Reply): string {
  return `${reply.prose}\n\n\`\`\`mermaid\n${reply.mermaid}\n\`\`\`\n`;
}

/** The reply's Mermaid with the correction made, as the editor leaves it. */
export function correctedMermaid(reply: Reply): string {
  return reply.mermaid
    .split('\n')
    .map(line => relabelLine(line, reply.fix.id, reply.fix.label))
    .join('\n');
}

/** The brackets a Mermaid flowchart node's label sits in, outermost
 *  first, by the shapes this page writes. */
const BRACKETS: readonly [string, string][] = [
  ['([', '])'],
  ['((', '))'],
  ['[', ']'],
  ['{', '}'],
];

/** The line with the label of node `id` replaced, where the line
 *  declares it; any other line as it was. */
export function relabelLine(line: string, id: string, label: string): string {
  for (const [open, close] of BRACKETS) {
    const at = line.indexOf(`${id}${open}`);
    if (at < 0) continue;
    const before = line[at - 1];
    if (before !== undefined && /[\w]/.test(before)) continue;
    const start = at + id.length + open.length;
    const end = line.indexOf(close, start);
    if (end < 0) continue;
    return line.slice(0, start) + label + line.slice(end);
  }
  return line;
}

/** The pigment each node of the reply is drawn in: where it starts and
 *  ends in woad, questions in ochre, steps in verdigris. */
export const REPLY_COLOURS: Readonly<Record<string, PaletteKey>> = {
  ask: 'sky',
  receipt: 'sky',
  found: 'amber',
  window: 'amber',
  number: 'teal',
  card: 'teal',
  agent: 'teal',
};

/** The document the theme section draws: a shop's checkout in a frame,
 *  each part in a pigment, so a theme's palette shows. */
export function checkoutDoc(lang: Lang): DiagramDoc {
  const ar = lang === 'ar';
  return {
    version: 1,
    kind: 'flowchart',
    direction: ar ? 'RL' : 'LR',
    nodes: [
      {
        id: 'web',
        label: ar ? 'واجهة المتجر' : 'Storefront',
        group: 'shop',
        style: { color: 'sky' },
      },
      {
        id: 'api',
        label: ar ? 'خدمة الطلبات' : 'Orders API',
        group: 'shop',
        style: { color: 'indigo' },
      },
      {
        id: 'pay',
        label: ar ? 'المدفوعات' : 'Payments',
        shape: 'cylinder',
        style: { color: 'amber' },
      },
      {
        id: 'stock',
        label: ar ? 'المخزون' : 'Stock',
        shape: 'cylinder',
        style: { color: 'emerald' },
      },
      {
        id: 'mail',
        label: ar ? 'البريد' : 'Email',
        shape: 'round',
        style: { color: 'violet' },
      },
    ],
    edges: [
      { id: 'e1', from: 'web', to: 'api', label: ar ? 'طلب' : 'order' },
      { id: 'e2', from: 'api', to: 'pay' },
      { id: 'e3', from: 'api', to: 'stock' },
      { id: 'e4', from: 'api', to: 'mail', dash: true },
    ],
    groups: [
      {
        id: 'shop',
        label: ar ? 'المتجر' : 'Shop',
        style: { color: 'slate' },
      },
    ],
  };
}

/** One kind of diagram in the gallery of kinds. */
export interface Kind {
  id: 'sequence' | 'class' | 'er' | 'state' | 'mindmap' | 'org';
  /** What it is drawn from: Mermaid text, or a document's JSON text. */
  format: 'mermaid' | 'json';
  source: Record<Lang, string>;
  /** The pigment of each node Mermaid gives no colour, by id. */
  colours?: Readonly<Record<string, PaletteKey>>;
}

const ORG_ROLES = {
  en: {
    head: 'Head of support',
    pay: 'Payments lead',
    ord: 'Orders lead',
    refunds: 'Refunds',
    charge: 'Chargebacks',
    delivery: 'Delivery',
    returns: 'Returns',
  },
  ar: {
    head: 'رئيس الدعم',
    pay: 'قائد المدفوعات',
    ord: 'قائد الطلبات',
    refunds: 'الاستردادات',
    charge: 'الاعتراضات',
    delivery: 'التوصيل',
    returns: 'المرتجعات',
  },
} as const;

function orgJson(lang: Lang): string {
  const r = ORG_ROLES[lang];
  const node = (id: string, label: string, color: PaletteKey) =>
    `    { "id": "${id}", "label": "${label}", "style": { "color": "${color}" } }`;
  const edge = (from: string, to: string) =>
    `    { "id": "${from}-${to}", "from": "${from}", "to": "${to}" }`;
  return `{
  "version": 1,
  "kind": "org",
  "direction": "TB",
  "nodes": [
${[
  node('head', r.head, 'indigo'),
  node('pay', r.pay, 'amber'),
  node('ord', r.ord, 'teal'),
  node('refunds', r.refunds, 'amber'),
  node('charge', r.charge, 'amber'),
  node('delivery', r.delivery, 'teal'),
  node('returns', r.returns, 'teal'),
].join(',\n')}
  ],
  "edges": [
${[
  edge('head', 'pay'),
  edge('head', 'ord'),
  edge('pay', 'refunds'),
  edge('pay', 'charge'),
  edge('ord', 'delivery'),
  edge('ord', 'returns'),
].join(',\n')}
  ]
}`;
}

export const KINDS: readonly Kind[] = [
  {
    id: 'sequence',
    format: 'mermaid',
    source: {
      en: `sequenceDiagram
  actor Customer
  participant Shop
  participant Bank
  Customer->>Shop: Ask for a refund
  Shop->>Bank: Refund 40.00 to the card
  Bank-->>Shop: Done
  Shop-->>Customer: Receipt by email`,
      ar: `sequenceDiagram
  actor C as العميل
  participant S as المتجر
  participant B as البنك
  C->>S: طلب استرداد
  S->>B: أعد ٤٠٫٠٠ إلى البطاقة
  B-->>S: تم
  S-->>C: الإيصال بالبريد`,
    },
    colours: {
      Customer: 'sky',
      Shop: 'teal',
      Bank: 'amber',
      C: 'sky',
      S: 'teal',
      B: 'amber',
    },
  },
  {
    id: 'class',
    format: 'mermaid',
    source: {
      en: `classDiagram
  class Order {
    +id: string
    +total: Money
    +refund(amount) Refund
  }
  class Refund {
    +amount: Money
    +reason: string
  }
  class Payment {
    +method: string
    +capture()
  }
  Order "1" --> "*" Refund
  Order "1" --> "1" Payment`,
      ar: `classDiagram
  class Order["الطلب"] {
    +id: string
    +total: Money
    +refund(amount) Refund
  }
  class Refund["الاسترداد"] {
    +amount: Money
    +reason: string
  }
  class Payment["الدفع"] {
    +method: string
    +capture()
  }
  Order "1" --> "*" Refund
  Order "1" --> "1" Payment`,
    },
    colours: { Order: 'indigo', Refund: 'amber', Payment: 'teal' },
  },
  {
    id: 'er',
    format: 'mermaid',
    source: {
      en: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE : contains
  ORDER ||--o{ REFUND : "may have"
  CUSTOMER {
    string name
    string email
  }
  ORDER {
    int id
    date placed
  }`,
      ar: `erDiagram
  CUSTOMER["العميل"] {
    string name
    string email
  }
  ORDER["الطلب"] {
    int id
    date placed
  }
  LINE["البند"]
  REFUND["الاسترداد"]
  CUSTOMER ||--o{ ORDER : "يقدّم"
  ORDER ||--|{ LINE : "يحوي"
  ORDER ||--o{ REFUND : "قد يكون له"`,
    },
    colours: {
      CUSTOMER: 'sky',
      ORDER: 'indigo',
      LINE: 'teal',
      REFUND: 'amber',
    },
  },
  {
    id: 'state',
    format: 'mermaid',
    source: {
      en: `stateDiagram-v2
  [*] --> Placed
  Placed --> Paid : payment taken
  Paid --> Shipped
  Shipped --> Delivered
  Paid --> Refunded : refund
  Delivered --> Refunded : return
  Delivered --> [*]
  Refunded --> [*]`,
      ar: `stateDiagram-v2
  state "مُقدَّم" as Placed
  state "مدفوع" as Paid
  state "مشحون" as Shipped
  state "مُسلَّم" as Delivered
  state "مُسترَد" as Refunded
  [*] --> Placed
  Placed --> Paid : تم الدفع
  Paid --> Shipped
  Shipped --> Delivered
  Paid --> Refunded : استرداد
  Delivered --> Refunded : إرجاع
  Delivered --> [*]
  Refunded --> [*]`,
    },
    colours: {
      Placed: 'sky',
      Paid: 'teal',
      Shipped: 'teal',
      Delivered: 'emerald',
      Refunded: 'amber',
    },
  },
  {
    id: 'mindmap',
    format: 'mermaid',
    source: {
      en: `mindmap
  root((Refund policy))
    Time
      Within 30 days
      Proof of purchase
    Method
      Back to the card
      Store credit
    Exceptions
      Sale items
      Gift cards`,
      ar: `mindmap
  root((سياسة الاسترداد))
    المدة
      خلال ٣٠ يومًا
      إثبات الشراء
    الطريقة
      إلى البطاقة
      رصيد في المتجر
    الاستثناءات
      منتجات التخفيض
      بطاقات الهدايا`,
    },
  },
  {
    id: 'org',
    format: 'json',
    source: { en: orgJson('en'), ar: orgJson('ar') },
  },
];

/** The drawing the Arabic section flips: one delivery flow, in each
 *  language, with a Latin word inside an Arabic line. */
export const DELIVERY: Record<Lang, string> = {
  en: `flowchart LR
  order([Order placed]) --> pack[Pack the box]
  pack --> city{Same city?}
  city -->|yes| courier[Courier today]
  city -->|no| post[Post, two days]
  courier --> sms([SMS with the tracking number])
  post --> sms`,
  ar: `flowchart RL
  order([تم الطلب]) --> pack[جهّز الصندوق]
  pack --> city{في المدينة نفسها؟}
  city -->|نعم| courier[مندوب اليوم]
  city -->|لا| post[البريد، خلال يومين]
  courier --> sms([رسالة SMS برقم التتبّع])
  post --> sms`,
};

/** The pigments of the delivery flow. */
export const DELIVERY_COLOURS: Readonly<Record<string, PaletteKey>> = {
  order: 'sky',
  pack: 'teal',
  city: 'amber',
  courier: 'teal',
  post: 'teal',
  sms: 'violet',
};

/** The full-page editor's sample: an order's way from the storefront to
 *  fulfilment, or to recovery when it is not paid, in three frames. */
export const EDITOR_SAMPLE: Record<Lang, string> = {
  en: `flowchart LR
  subgraph storefront [Storefront]
    cart[Cart] --> checkout[Checkout]
  end
  checkout --> paid{Paid?}
  subgraph fulfilment [Fulfilment]
    pick[Pick and pack] --> ship([Ship])
  end
  subgraph recovery [Recovery]
    release[Release stock] --> email[Email the buyer]
  end
  paid -->|yes| pick
  paid -->|no| release`,
  ar: `flowchart RL
  subgraph storefront [واجهة المتجر]
    cart[السلة] --> checkout[الدفع]
  end
  checkout --> paid{تم الدفع؟}
  subgraph fulfilment [التجهيز]
    pick[التجميع والتغليف] --> ship([الشحن])
  end
  subgraph recovery [الاسترداد]
    release[إلغاء الحجز] --> email[إبلاغ المشتري]
  end
  paid -->|نعم| pick
  paid -->|لا| release`,
};

/** The pigments of the editor's sample. */
export const EDITOR_COLOURS: Readonly<Record<string, PaletteKey>> = {
  cart: 'sky',
  checkout: 'sky',
  paid: 'amber',
  pick: 'teal',
  ship: 'teal',
  release: 'rose',
  email: 'rose',
};
