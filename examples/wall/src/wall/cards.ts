import type { ArrowHead, BuiltinShape, Side } from '@drawsmith/core';

/*
 * The fifteen patterns, written once. Both pages are made from this file:
 * the poster turns each card into a document of its own for `Diagram`,
 * and the editor turns all of them into one document with a frame per
 * card (see `documents.ts`). Nothing here is drawn by hand: a card says
 * what its boxes are, where they sit on a small grid and what joins them,
 * and the library draws it.
 *
 * Places are cells of a grid four columns wide and three rows deep, the
 * same grid for every card, so every diagram is drawn at the same scale.
 * Halves are allowed where a box sits between two cells.
 */

/** Words in both languages of the page. */
export interface Words {
  en: string;
  ar: string;
}

/** The two languages. */
export type Lang = keyof Words;

/** One box of a card. */
export interface CardNode {
  id: string;
  label: Words;
  /** Column and row on the card's grid. */
  at: readonly [number, number];
  /** A built-in shape. Absent: a rounded box. */
  shape?: BuiltinShape;
  /** A step that is planned or optional: drawn with a dashed outline. */
  planned?: boolean;
  /** The box the card is about: drawn in the accent. */
  accent?: boolean;
}

/** One line of a card. */
export interface CardEdge {
  from: string;
  to: string;
  label?: Words;
  /** A path that is planned or optional. */
  dashed?: boolean;
  /** Part of the path the card is about: drawn in the accent. */
  hot?: boolean;
  /** The head at the far end. Absent: the theme's arrow. */
  head?: ArrowHead;
  /** The sides the line leaves and arrives by, as read left to right;
   *  mirrored for right to left. Absent: the router chooses. */
  fromPort?: Side;
  toPort?: Side;
}

/** A small note in the diagram, under or beside the boxes. */
export interface CardNote {
  text: Words;
  at: readonly [number, number];
}

/** A frame inside a card round some of its boxes. */
export interface CardFrame {
  id: string;
  label: Words;
  members: readonly string[];
}

/** One pattern. */
export interface Card {
  id: string;
  title: Words;
  caption: Words;
  nodes: readonly CardNode[];
  edges: readonly CardEdge[];
  notes?: readonly CardNote[];
  frames?: readonly CardFrame[];
}

export const CARDS: readonly Card[] = [
  {
    id: 'streamed-render',
    title: { en: 'Streamed render', ar: 'عرض متدفّق من الخادم' },
    caption: {
      en: 'The server sends the page shell at once and streams the slow parts into the same response.',
      ar: 'يرسل الخادم هيكل الصفحة فورًا، ثم يُلحق الأجزاء البطيئة بالاستجابة نفسها حين تجهز.',
    },
    nodes: [
      {
        id: 'request',
        label: { en: 'request', ar: 'الطلب' },
        at: [0, 0],
        shape: 'stadium',
      },
      {
        id: 'render',
        label: { en: 'render', ar: 'العرض' },
        at: [1, 0],
        accent: true,
      },
      {
        id: 'shell',
        label: { en: 'html shell', ar: 'هيكل الصفحة' },
        at: [2, 0],
      },
      { id: 'browser', label: { en: 'browser', ar: 'المتصفح' }, at: [3, 0] },
      {
        id: 'query',
        label: { en: 'slow query', ar: 'استعلام بطيء' },
        at: [1, 1],
        shape: 'cylinder',
      },
      { id: 'chunk', label: { en: 'late chunk', ar: 'جزء متأخر' }, at: [2, 1] },
    ],
    edges: [
      { from: 'request', to: 'render' },
      { from: 'render', to: 'shell', hot: true },
      { from: 'shell', to: 'browser', hot: true },
      { from: 'render', to: 'query' },
      { from: 'query', to: 'chunk' },
      { from: 'chunk', to: 'browser' },
    ],
    notes: [
      {
        text: {
          en: 'one response, flushed twice',
          ar: 'استجابة واحدة تُرسل على دفعتين',
        },
        at: [0, 2],
      },
    ],
  },
  {
    id: 'islands',
    title: { en: 'Islands', ar: 'جزر تفاعلية' },
    caption: {
      en: 'Most of the page is plain HTML. Only the parts that react to the visitor load script.',
      ar: 'معظم الصفحة HTML ثابت، ولا يُحمَّل السكربت إلا للأجزاء التي تتفاعل مع الزائر.',
    },
    nodes: [
      {
        id: 'page',
        label: { en: 'static html', ar: 'صفحة ثابتة' },
        at: [0, 1],
        shape: 'document',
      },
      { id: 'header', label: { en: 'header', ar: 'الترويسة' }, at: [1, 0] },
      {
        id: 'cart',
        label: { en: 'cart island', ar: 'جزيرة السلة' },
        at: [1, 1],
        accent: true,
      },
      { id: 'footer', label: { en: 'footer', ar: 'التذييل' }, at: [1, 2] },
      {
        id: 'script',
        label: { en: 'cart.js', ar: 'cart.js' },
        at: [2, 1],
        shape: 'document',
      },
      { id: 'live', label: { en: 'live cart', ar: 'سلة حيّة' }, at: [3, 1] },
    ],
    edges: [
      { from: 'page', to: 'header' },
      { from: 'page', to: 'cart', hot: true },
      { from: 'page', to: 'footer' },
      { from: 'cart', to: 'script', hot: true },
      {
        from: 'script',
        to: 'live',
        hot: true,
        label: { en: 'hydrate', ar: 'تفعيل' },
      },
    ],
    notes: [
      {
        text: {
          en: 'header and footer ship no script',
          ar: 'الترويسة والتذييل بلا أي سكربت',
        },
        at: [2, 2],
      },
    ],
  },
  {
    id: 'app-shell',
    title: { en: 'One shell, many apps', ar: 'هيكل واحد وتطبيقات عدة' },
    caption: {
      en: 'A thin shell owns the page and the routes. Each area is a separately built app it loads when visited.',
      ar: 'هيكل خفيف يملك الصفحة والمسارات، ويحمّل كل قسم تطبيقًا مبنيًا على حدة عند زيارته.',
    },
    nodes: [
      {
        id: 'shell',
        label: { en: 'app shell', ar: 'الهيكل' },
        at: [1.5, 1],
        shape: 'hexagon',
        accent: true,
      },
      { id: 'catalog', label: { en: 'catalog', ar: 'الكتالوج' }, at: [0, 0] },
      { id: 'checkout', label: { en: 'checkout', ar: 'الدفع' }, at: [3, 0] },
      { id: 'account', label: { en: 'account', ar: 'الحساب' }, at: [0, 2] },
      {
        id: 'search',
        label: { en: 'search', ar: 'البحث' },
        at: [3, 2],
        planned: true,
      },
    ],
    edges: [
      { from: 'shell', to: 'catalog' },
      { from: 'shell', to: 'checkout' },
      { from: 'shell', to: 'account' },
      { from: 'shell', to: 'search', dashed: true },
    ],
    notes: [
      {
        text: { en: 'each one deploys alone', ar: 'كلٌّ منها يُنشر وحده' },
        at: [1.5, 2],
      },
    ],
  },
  {
    id: 'tokens',
    title: { en: 'Tokens to apps', ar: 'من رموز التصميم إلى التطبيقات' },
    caption: {
      en: 'One set of design tokens becomes styles for each platform, then components, then the apps that use them.',
      ar: 'مجموعة واحدة من رموز التصميم تصير أنماطًا لكل منصة، ثم مكونات، ثم تطبيقات تستعملها.',
    },
    nodes: [
      {
        id: 'tokens',
        label: { en: 'tokens', ar: 'رموز التصميم' },
        at: [0, 1],
        shape: 'document',
        accent: true,
      },
      {
        id: 'webkit',
        label: { en: 'web kit', ar: 'مكتبة الويب' },
        at: [1.5, 0],
      },
      {
        id: 'mobilekit',
        label: { en: 'mobile kit', ar: 'مكتبة الجوال' },
        at: [1.5, 2],
      },
      { id: 'site', label: { en: 'site', ar: 'الموقع' }, at: [3, 0] },
      {
        id: 'dashboard',
        label: { en: 'dashboard', ar: 'لوحة التحكم' },
        at: [3, 1],
      },
      {
        id: 'app',
        label: { en: 'mobile app', ar: 'تطبيق الجوال' },
        at: [3, 2],
      },
    ],
    edges: [
      { from: 'tokens', to: 'webkit', hot: true },
      { from: 'tokens', to: 'mobilekit', hot: true },
      { from: 'webkit', to: 'site' },
      { from: 'webkit', to: 'dashboard' },
      { from: 'mobilekit', to: 'app' },
    ],
  },
  {
    id: 'edge-cache',
    title: { en: 'Edge cache', ar: 'ذاكرة مؤقتة على الحافة' },
    caption: {
      en: 'Responses are kept close to the visitor. Only a miss travels on to the origin.',
      ar: 'تُحفظ الاستجابات قريبًا من الزائر، ولا يذهب إلى الخادم الأصلي إلا ما لم يُعثر عليه.',
    },
    nodes: [
      {
        id: 'visitor',
        label: { en: 'visitor', ar: 'الزائر' },
        at: [0, 0],
        shape: 'stadium',
      },
      {
        id: 'edge',
        label: { en: 'edge cache', ar: 'ذاكرة الحافة' },
        at: [1, 0],
        accent: true,
      },
      {
        id: 'origin',
        label: { en: 'origin', ar: 'الخادم الأصلي' },
        at: [3, 0],
      },
      {
        id: 'copy',
        label: { en: 'cached copy', ar: 'نسخة محفوظة' },
        at: [3, 1.5],
        shape: 'cylinder',
      },
    ],
    edges: [
      { from: 'visitor', to: 'edge' },
      { from: 'edge', to: 'origin', label: { en: 'miss', ar: 'غير موجود' } },
      {
        from: 'origin',
        to: 'copy',
        fromPort: 'bottom',
        toPort: 'top',
        label: { en: 'fill', ar: 'تخزين' },
      },
      {
        from: 'copy',
        to: 'edge',
        hot: true,
        fromPort: 'left',
        toPort: 'bottom',
        label: { en: 'hit', ar: 'موجود' },
      },
    ],
    notes: [
      {
        text: {
          en: 'a hit never reaches the origin',
          ar: 'ما يوجد في الذاكرة لا يصل إلى الأصل',
        },
        at: [0, 2],
      },
    ],
  },
  {
    id: 'optimistic',
    title: { en: 'Optimistic update', ar: 'تحديث متفائل' },
    caption: {
      en: 'The screen changes before the server answers. A failed write puts it back.',
      ar: 'تتغير الشاشة قبل أن يرد الخادم، وإذا فشل الحفظ عادت كما كانت.',
    },
    nodes: [
      {
        id: 'click',
        label: { en: 'click like', ar: 'نقرة إعجاب' },
        at: [0, 1],
        shape: 'stadium',
      },
      {
        id: 'ui',
        label: { en: 'update ui', ar: 'تحديث الواجهة' },
        at: [1, 1],
        accent: true,
      },
      {
        id: 'send',
        label: { en: 'send write', ar: 'إرسال الحفظ' },
        at: [2, 1],
      },
      {
        id: 'saved',
        label: { en: 'saved?', ar: 'حُفظ؟' },
        at: [3, 1],
        shape: 'diamond',
      },
      { id: 'keep', label: { en: 'keep it', ar: 'تثبيت' }, at: [3, 2.25] },
      {
        id: 'undo',
        label: { en: 'roll back', ar: 'تراجع' },
        at: [2, 0],
        planned: true,
      },
    ],
    edges: [
      { from: 'click', to: 'ui' },
      { from: 'ui', to: 'send', hot: true },
      { from: 'send', to: 'saved', hot: true },
      {
        from: 'saved',
        to: 'keep',
        fromPort: 'bottom',
        label: { en: 'yes', ar: 'نعم' },
      },
      {
        from: 'saved',
        to: 'undo',
        dashed: true,
        fromPort: 'top',
        label: { en: 'no', ar: 'لا' },
      },
      { from: 'undo', to: 'ui', dashed: true, toPort: 'top' },
    ],
  },
  {
    id: 'queue',
    title: { en: 'Queue in between', ar: 'طابور في المنتصف' },
    caption: {
      en: 'The request is accepted and queued. A worker does the slow part at its own pace.',
      ar: 'يُقبل الطلب ويوضع في الطابور، ثم ينجز العامل الجزء البطيء بإيقاعه.',
    },
    nodes: [
      {
        id: 'form',
        label: { en: 'signup form', ar: 'نموذج التسجيل' },
        at: [0, 0],
      },
      { id: 'api', label: { en: 'api', ar: 'واجهة API' }, at: [1, 0] },
      {
        id: 'jobs',
        label: { en: 'job queue', ar: 'الطابور' },
        at: [2, 0],
        shape: 'queue',
        accent: true,
      },
      { id: 'worker', label: { en: 'worker', ar: 'العامل' }, at: [3, 0] },
      {
        id: 'service',
        label: { en: 'slow service', ar: 'خدمة بطيئة' },
        at: [3, 1.5],
      },
      {
        id: 'failed',
        label: { en: 'dead letters', ar: 'مهام فاشلة' },
        at: [2, 1.5],
        planned: true,
      },
    ],
    edges: [
      { from: 'form', to: 'api' },
      { from: 'api', to: 'jobs', hot: true },
      { from: 'jobs', to: 'worker', hot: true },
      { from: 'worker', to: 'service' },
      {
        from: 'worker',
        to: 'failed',
        dashed: true,
        label: { en: 'retries', ar: 'بعد المحاولات' },
      },
    ],
    notes: [
      {
        text: {
          en: 'the form answers before the work runs',
          ar: 'يرد النموذج قبل أن يبدأ العمل',
        },
        at: [0, 1.5],
      },
    ],
  },
  {
    id: 'flags',
    title: { en: 'Flags at the edge', ar: 'رايات الميزات على الحافة' },
    caption: {
      en: 'The flag is read at the edge, so each visitor gets one variant with no flash of the other.',
      ar: 'تُقرأ الراية على الحافة، فيصل كل زائر إلى نسخة واحدة دون أن تومض الأخرى.',
    },
    nodes: [
      {
        id: 'request',
        label: { en: 'request', ar: 'الطلب' },
        at: [0, 1],
        shape: 'stadium',
      },
      {
        id: 'flag',
        label: { en: 'read flag', ar: 'الراية' },
        at: [1, 1],
        shape: 'hexagon',
        accent: true,
      },
      { id: 'a', label: { en: 'page a', ar: 'الصفحة أ' }, at: [2, 0] },
      {
        id: 'b',
        label: { en: 'page b', ar: 'الصفحة ب' },
        at: [2, 2],
        planned: true,
      },
      {
        id: 'response',
        label: { en: 'response', ar: 'الاستجابة' },
        at: [3, 1],
      },
    ],
    edges: [
      { from: 'request', to: 'flag' },
      {
        from: 'flag',
        to: 'a',
        hot: true,
        fromPort: 'top',
        label: { en: 'on', ar: 'مفعّلة' },
      },
      {
        from: 'flag',
        to: 'b',
        dashed: true,
        fromPort: 'bottom',
        label: { en: 'off', ar: 'معطّلة' },
      },
      { from: 'a', to: 'response', hot: true },
      { from: 'b', to: 'response', dashed: true },
    ],
  },
  {
    id: 'shadow-root',
    title: { en: 'Widget in a shadow root', ar: 'أداة داخل جذر ظل' },
    caption: {
      en: 'The widget brings its own styles. The page’s rules stop at the shadow boundary.',
      ar: 'تحمل الأداة أنماطها معها، وتتوقف قواعد الصفحة عند حدود جذر الظل.',
    },
    nodes: [
      { id: 'host', label: { en: 'host page', ar: 'المضيف' }, at: [0, 0] },
      {
        id: 'widget',
        label: { en: 'widget', ar: 'الأداة' },
        at: [1.75, 1],
        accent: true,
      },
      {
        id: 'styles',
        label: { en: 'own styles', ar: 'أنماطها' },
        at: [2.75, 1],
        shape: 'document',
      },
      {
        id: 'pagecss',
        label: { en: 'page css', ar: 'أنماط الصفحة' },
        at: [0, 2],
        shape: 'document',
      },
    ],
    edges: [
      { from: 'host', to: 'widget', label: { en: 'mount', ar: 'تركيب' } },
      { from: 'styles', to: 'widget', hot: true },
      {
        from: 'pagecss',
        to: 'widget',
        dashed: true,
        head: 'cross',
        toPort: 'bottom',
        label: { en: 'blocked', ar: 'محجوبة' },
      },
    ],
    frames: [
      {
        id: 'root',
        label: { en: 'shadow root', ar: 'جذر الظل' },
        members: ['widget', 'styles'],
      },
    ],
  },
  {
    id: 'one-definition',
    title: {
      en: 'One definition, many screens',
      ar: 'تعريف واحد لشاشات كثيرة',
    },
    caption: {
      en: 'Screens are described once as data. A generator writes the native code for each platform.',
      ar: 'تُوصف الشاشات مرة واحدة كبيانات، ويكتب المولّد الشيفرة الأصلية لكل منصة.',
    },
    nodes: [
      {
        id: 'spec',
        label: { en: 'screen spec', ar: 'وصف الشاشة' },
        at: [0, 1],
        shape: 'document',
      },
      {
        id: 'generator',
        label: { en: 'generator', ar: 'المولّد' },
        at: [1, 1],
        shape: 'hexagon',
        accent: true,
      },
      { id: 'web', label: { en: 'web view', ar: 'واجهة الويب' }, at: [3, 0] },
      { id: 'ios', label: { en: 'ios view', ar: 'واجهة iOS' }, at: [3, 1] },
      {
        id: 'android',
        label: { en: 'android view', ar: 'واجهة أندرويد' },
        at: [3, 2],
      },
    ],
    edges: [
      { from: 'spec', to: 'generator', hot: true },
      { from: 'generator', to: 'web' },
      { from: 'generator', to: 'ios' },
      { from: 'generator', to: 'android' },
    ],
    notes: [
      {
        text: {
          en: 'one review, three outputs',
          ar: 'مراجعة واحدة وثلاثة مخرجات',
        },
        at: [0, 2],
      },
    ],
  },
  {
    id: 'strangler',
    title: { en: 'Route by route migration', ar: 'انتقال مسارًا بعد مسار' },
    caption: {
      en: 'A router in front sends finished routes to the new app and everything else to the old one.',
      ar: 'يوجّه موزّع أمامي المسارات المكتملة إلى التطبيق الجديد، وكل ما عداها إلى القديم.',
    },
    nodes: [
      {
        id: 'request',
        label: { en: 'request', ar: 'الطلب' },
        at: [0, 1],
        shape: 'stadium',
      },
      {
        id: 'router',
        label: { en: 'router', ar: 'الموزّع' },
        at: [1, 1],
        shape: 'hexagon',
      },
      {
        id: 'new',
        label: { en: 'new app', ar: 'تطبيق جديد' },
        at: [3, 0],
        accent: true,
      },
      {
        id: 'next',
        label: { en: 'next route', ar: 'المسار التالي' },
        at: [3, 1],
        planned: true,
      },
      {
        id: 'legacy',
        label: { en: 'legacy app', ar: 'تطبيق قديم' },
        at: [3, 2],
      },
    ],
    edges: [
      { from: 'request', to: 'router' },
      {
        from: 'router',
        to: 'new',
        hot: true,
        fromPort: 'top',
        label: { en: '/account', ar: '/account' },
      },
      {
        from: 'router',
        to: 'next',
        dashed: true,
        label: { en: '/orders', ar: '/orders' },
      },
      {
        from: 'router',
        to: 'legacy',
        fromPort: 'bottom',
        label: { en: 'the rest', ar: 'الباقي' },
      },
    ],
  },
  {
    id: 'offline-first',
    title: { en: 'Offline first', ar: 'العمل دون اتصال أولًا' },
    caption: {
      en: 'Every change is written locally first and sent on when there is a connection.',
      ar: 'يُكتب كل تغيير محليًا أولًا، ثم يُرسل حين يتوفر الاتصال.',
    },
    nodes: [
      { id: 'ui', label: { en: 'ui', ar: 'الواجهة' }, at: [0, 0] },
      {
        id: 'local',
        label: { en: 'local db', ar: 'قاعدة محلية' },
        at: [1, 0],
        shape: 'cylinder',
        accent: true,
      },
      {
        id: 'outbox',
        label: { en: 'outbox', ar: 'الصادر' },
        at: [1, 1.5],
        shape: 'queue',
      },
      { id: 'sync', label: { en: 'sync', ar: 'المزامنة' }, at: [2, 1.5] },
      { id: 'server', label: { en: 'server', ar: 'الخادم' }, at: [3, 1.5] },
    ],
    edges: [
      { from: 'ui', to: 'local', hot: true },
      { from: 'local', to: 'outbox' },
      { from: 'outbox', to: 'sync' },
      {
        from: 'sync',
        to: 'server',
        dashed: true,
        label: { en: 'online', ar: 'عند الاتصال' },
      },
      {
        from: 'sync',
        to: 'local',
        hot: true,
        label: { en: 'merge', ar: 'دمج' },
      },
    ],
    notes: [
      {
        text: {
          en: 'works the same with no network',
          ar: 'تعمل كما هي دون شبكة',
        },
        at: [2, 0],
      },
    ],
  },
  {
    id: 'one-socket',
    title: { en: 'One socket, many listeners', ar: 'اتصال واحد ومستمعون كثر' },
    caption: {
      en: 'Event sources share one connection. The page hands each message to the parts that listen for it.',
      ar: 'تتشارك مصادر الأحداث اتصالًا واحدًا، وتوزّع الصفحة كل رسالة على الأجزاء التي تنتظرها.',
    },
    nodes: [
      { id: 'orders', label: { en: 'orders', ar: 'الطلبات' }, at: [0, 0] },
      { id: 'chat', label: { en: 'chat', ar: 'المحادثة' }, at: [0, 2] },
      {
        id: 'server',
        label: { en: 'push hub', ar: 'مركز الدفع' },
        at: [1, 1],
        shape: 'hexagon',
      },
      {
        id: 'socket',
        label: { en: 'one socket', ar: 'اتصال واحد' },
        at: [2, 1],
        shape: 'stadium',
        accent: true,
      },
      {
        id: 'badge',
        label: { en: 'cart badge', ar: 'شارة السلة' },
        at: [3, 0],
      },
      {
        id: 'panel',
        label: { en: 'chat panel', ar: 'لوحة المحادثة' },
        at: [3, 1],
      },
      {
        id: 'toast',
        label: { en: 'toast', ar: 'تنبيه' },
        at: [3, 2],
        planned: true,
      },
    ],
    edges: [
      { from: 'orders', to: 'server' },
      { from: 'chat', to: 'server' },
      { from: 'server', to: 'socket', hot: true },
      { from: 'socket', to: 'badge' },
      { from: 'socket', to: 'panel' },
      { from: 'socket', to: 'toast', dashed: true },
    ],
  },
  {
    id: 'pipeline',
    title: { en: 'Commit to production', ar: 'من الإيداع إلى الإنتاج' },
    caption: {
      en: 'Every push is built and checked, gets a preview address, and is promoted once approved.',
      ar: 'كل دفعة تُبنى وتُفحص وتحصل على رابط معاينة، ثم تُرقّى إلى الإنتاج بعد اعتمادها.',
    },
    nodes: [
      {
        id: 'commit',
        label: { en: 'commit', ar: 'إيداع' },
        at: [0, 0],
        shape: 'stadium',
      },
      { id: 'build', label: { en: 'build', ar: 'البناء' }, at: [1, 0] },
      { id: 'checks', label: { en: 'checks', ar: 'الفحوص' }, at: [2, 0] },
      {
        id: 'preview',
        label: { en: 'preview url', ar: 'رابط المعاينة' },
        at: [3, 0],
        accent: true,
      },
      {
        id: 'production',
        label: { en: 'production', ar: 'الإنتاج' },
        at: [3, 1.5],
      },
      {
        id: 'previous',
        label: { en: 'last release', ar: 'آخر إصدار' },
        at: [1.5, 1.5],
        planned: true,
      },
    ],
    edges: [
      { from: 'commit', to: 'build' },
      { from: 'build', to: 'checks' },
      { from: 'checks', to: 'preview', hot: true },
      {
        from: 'preview',
        to: 'production',
        label: { en: 'approve', ar: 'اعتماد' },
      },
      {
        from: 'production',
        to: 'previous',
        dashed: true,
        label: { en: 'roll back', ar: 'تراجع' },
      },
    ],
  },
  {
    id: 'bff',
    title: { en: 'A backend for each front end', ar: 'خادم وسيط لكل واجهة' },
    caption: {
      en: 'Each client talks to a thin server shaped for its screens, which calls the shared services.',
      ar: 'يتحدث كل عميل إلى خادم خفيف مفصّل على شاشاته، وهو بدوره يستدعي الخدمات المشتركة.',
    },
    nodes: [
      { id: 'web', label: { en: 'web app', ar: 'تطبيق الويب' }, at: [0, 0] },
      {
        id: 'mobile',
        label: { en: 'mobile app', ar: 'تطبيق الجوال' },
        at: [0, 2],
      },
      {
        id: 'webbff',
        label: { en: 'web bff', ar: 'وسيط الويب' },
        at: [1, 0],
        accent: true,
      },
      {
        id: 'mobilebff',
        label: { en: 'mobile bff', ar: 'وسيط الجوال' },
        at: [1, 2],
        accent: true,
      },
      { id: 'services', label: { en: 'services', ar: 'الخدمات' }, at: [2, 1] },
      {
        id: 'data',
        label: { en: 'data', ar: 'البيانات' },
        at: [3, 1],
        shape: 'cylinder',
      },
    ],
    edges: [
      { from: 'web', to: 'webbff', hot: true },
      { from: 'mobile', to: 'mobilebff', hot: true },
      { from: 'webbff', to: 'services' },
      { from: 'mobilebff', to: 'services' },
      { from: 'services', to: 'data' },
    ],
  },
];
