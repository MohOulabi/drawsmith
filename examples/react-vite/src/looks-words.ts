// What the looks page shows besides the editor: the diagrams of the
// gallery, and the short article with a chat reply, in English and in
// Arabic. The page's own bar stays in English; it is a tool, not a look.

import { SAMPLES } from './samples';

export type Language = 'en' | 'ar';

function sample(id: string): string {
  const text = SAMPLES.find(s => s.id === id)?.text;
  if (typeof text !== 'string') throw new Error(`no sample ${id}`);
  return text;
}

export interface GalleryItem {
  id: string;
  title: Record<Language, string>;
  note: Record<Language, string>;
  source: string;
  /** Drawn with the built-in icons. */
  icons?: true;
}

/** One diagram of each kind the engine draws. */
export const GALLERY: GalleryItem[] = [
  {
    id: 'k8s',
    title: { en: 'Flowchart with groups', ar: 'مخطط انسيابي بمجموعات' },
    note: {
      en: 'Nested subgraphs, labels on edges, several colours.',
      ar: 'مجموعات متداخلة وتسميات على الوصلات وعدة ألوان.',
    },
    source: sample('k8s'),
  },
  {
    id: 'payment',
    title: { en: 'Sequence', ar: 'مخطط تسلسلي' },
    note: {
      en: 'Lifelines, activations, a fragment and notes.',
      ar: 'خطوط حياة وتنشيطات ومقطع وملاحظات.',
    },
    source: sample('payment'),
  },
  {
    id: 'domain',
    title: { en: 'Class', ar: 'مخطط الأصناف' },
    note: {
      en: 'Compartments, stereotypes and relation ends.',
      ar: 'أقسام وقوالب ونهايات العلاقات.',
    },
    source: sample('domain'),
  },
  {
    id: 'billing',
    title: { en: 'Entity relationship', ar: 'مخطط الكيانات والعلاقات' },
    note: {
      en: 'Tables with key columns and crow’s feet.',
      ar: 'جداول بأعمدة المفاتيح ونهايات التعدد.',
    },
    source: sample('billing'),
  },
  {
    id: 'lifecycle',
    title: { en: 'State', ar: 'مخطط الحالات' },
    note: {
      en: 'Start and end marks, composite states, transitions.',
      ar: 'علامات البداية والنهاية وحالات مركبة وانتقالات.',
    },
    source: sample('lifecycle'),
  },
  {
    id: 'launch',
    title: { en: 'Mind map', ar: 'خريطة ذهنية' },
    note: {
      en: 'Branches coloured round their root.',
      ar: 'فروع ملونة حول جذرها.',
    },
    source: sample('launch'),
  },
  {
    id: 'serverless',
    title: { en: 'Architecture with icons', ar: 'بنية بأيقونات' },
    note: {
      en: 'Services drawn as icons inside groups.',
      ar: 'خدمات مرسومة أيقونات داخل مجموعات.',
    },
    source: sample('serverless'),
    icons: true,
  },
  {
    id: 'release',
    title: { en: 'Arabic and English', ar: 'العربية والإنجليزية' },
    note: {
      en: 'Labels in both scripts, some mixed in one line.',
      ar: 'تسميات بالخطين، وبعضها مختلط في سطر واحد.',
    },
    source: sample('release'),
  },
];

/** The diagram the article sets in its column, small enough to read
 *  there, in each language. */
export const ARTICLE_DIAGRAM: Record<Language, string> = {
  en: `flowchart TB
  subgraph shop[Shop]
    cart[Cart] --> signed{Signed in?}
    signed -->|yes| pay[Payment]
    signed -->|no| guest[Guest details] --> pay
  end
  subgraph warehouse[Warehouse]
    pick[Pick and pack] --> ship([Parcel leaves])
  end
  pay -->|paid| pick
  pay -.->|declined| cart`,
  ar: `flowchart TB
  subgraph shop[المتجر]
    cart[السلة] --> signed{مسجل الدخول؟}
    signed -->|نعم| pay[الدفع]
    signed -->|لا| guest[بيانات الضيف] --> pay
  end
  subgraph warehouse[المستودع]
    pick[التجهيز والتغليف] --> ship([خروج الطرد])
  end
  pay -->|مدفوع| pick
  pay -.->|مرفوض| cart`,
};

/** The diagram inside the chat reply, in each language. */
export const REPLY_DIAGRAM: Record<Language, string> = {
  en: `flowchart LR
  req[Request] --> cache{In cache?}
  cache -->|yes| hit[Serve cached copy]
  cache -->|no| origin[Ask the origin]
  origin --> store[Store for ten minutes]
  store --> hit`,
  ar: `flowchart LR
  req[الطلب] --> cache{في الذاكرة المؤقتة؟}
  cache -->|نعم| hit[أرسل النسخة المحفوظة]
  cache -->|لا| origin[اسأل الخادم الأصلي]
  origin --> store[احفظها عشر دقائق]
  store --> hit`,
};

export interface ArticleWords {
  eyebrow: string;
  title: string;
  lead: string;
  before: string;
  caption: string;
  after: string;
  chatTitle: string;
  question: string;
  answer: string;
  answerAfter: string;
  galleryTitle: string;
  galleryLead: string;
  editorName: string;
}

export const WORDS: Record<Language, ArticleWords> = {
  en: {
    eyebrow: 'Guide',
    title: 'How an order travels',
    lead: 'Most of a shop’s complexity hides between the moment a customer presses the button and the moment a parcel leaves the warehouse.',
    before:
      'The steps are simple on their own; it is the number of them, and the ways each can fail, that make the whole hard to hold in one’s head. The checkout is where the branches multiply: a cart can be empty, a customer may or may not be signed in, and a card can be declined and tried again.',
    caption: 'Figure 1. An order, from the cart to the warehouse door.',
    after:
      'Each of those paths needs a screen and a message, and each needs a test. Drawn as a picture, the paths that end in the same place are easy to see, and so are the ones that end nowhere.',
    chatTitle: 'A reply in a chat',
    question: 'Why does the product page sometimes show an old price?',
    answer:
      'Because a cache sits in front of every product page. It answers most requests on its own and only asks the origin when it has nothing fresh:',
    answerAfter:
      'A price changed inside those ten minutes stays old until the stored copy expires. Clearing that one page from the cache when the price changes fixes it.',
    galleryTitle: 'Diagram types',
    galleryLead:
      'One diagram of each kind the engine draws, read only, at the size of its card.',
    editorName: 'Diagram editor',
  },
  ar: {
    eyebrow: 'دليل',
    title: 'رحلة الطلب',
    lead: 'يختبئ معظم تعقيد المتجر بين لحظة ضغط العميل على الزر ولحظة خروج الطرد من المستودع.',
    before:
      'كل خطوة بسيطة وحدها، لكن عددها والطرق التي قد تتعثر بها كل واحدة تجعل الصورة كاملة صعبة الإحاطة. وعند الدفع تتشعب المسارات: قد تكون السلة فارغة، وقد يكون العميل مسجلًا أو لا، وقد تُرفض البطاقة ثم تُجرَّب مرة أخرى.',
    caption: 'الشكل ١. الطلب، من السلة إلى باب المستودع.',
    after:
      'يحتاج كل مسار من هذه المسارات إلى شاشة ورسالة واختبار. وحين تُرسم صورةً يسهل أن ترى المسارات التي تنتهي في المكان نفسه، وتلك التي لا تنتهي إلى شيء.',
    chatTitle: 'رد في محادثة',
    question: 'لماذا تعرض صفحة المنتج أحيانًا سعرًا قديمًا؟',
    answer:
      'لأن أمام كل صفحة منتج ذاكرة مؤقتة تجيب عن معظم الطلبات وحدها، ولا تسأل الخادم الأصلي إلا حين لا تجد نسخة حديثة:',
    answerAfter:
      'السعر الذي يتغير خلال تلك الدقائق العشر يبقى قديمًا حتى تنتهي صلاحية النسخة المحفوظة. ويكفي حذف تلك الصفحة وحدها من الذاكرة المؤقتة عند تغيير السعر.',
    galleryTitle: 'أنواع المخططات',
    galleryLead: 'مخطط واحد من كل نوع يرسمه المحرك، للقراءة فقط، بحجم بطاقته.',
    editorName: 'محرر المخططات',
  },
};
