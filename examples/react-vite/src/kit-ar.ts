// The kit page in Arabic: the editor's dictionary and the kit's, each
// written in full, so a key added to either fails to compile here until it
// is translated. Counts follow Arabic's six plural forms, which
// Intl.PluralRules('ar') tells apart.

import type { ElementCounts, Labels } from '@drawsmith/react/edit';
import type { UiLabels } from '@drawsmith/react/ui';

const PLURAL = new Intl.PluralRules('ar');
const NUMBER = new Intl.NumberFormat('ar');
const PERCENT = new Intl.NumberFormat('ar', {
  style: 'percent',
  maximumFractionDigits: 0,
});

/** The forms of a counted noun: one, two, three to ten, eleven to
 *  ninety-nine, and the rest (a hundred, and nought after a number). */
interface Forms {
  zero: string;
  one: string;
  two: string;
  few: string;
  many: string;
  other: string;
}

function count(n: number, forms: Forms): string {
  const form = PLURAL.select(n) as keyof Forms;
  const text = forms[form] ?? forms.other;
  return text.replace('#', NUMBER.format(n));
}

const NODES: Forms = {
  zero: 'لا عقد',
  one: 'عقدة واحدة',
  two: 'عقدتان',
  few: '# عقد',
  many: '# عقدة',
  other: '# عقدة',
};
const EDGES: Forms = {
  zero: 'لا وصلات',
  one: 'وصلة واحدة',
  two: 'وصلتان',
  few: '# وصلات',
  many: '# وصلة',
  other: '# وصلة',
};
const GROUPS: Forms = {
  zero: 'لا مجموعات',
  one: 'مجموعة واحدة',
  two: 'مجموعتان',
  few: '# مجموعات',
  many: '# مجموعة',
  other: '# مجموعة',
};
const SHAPES: Forms = {
  zero: 'لا أشكال',
  one: 'شكل واحد',
  two: 'شكلان',
  few: '# أشكال',
  many: '# شكلًا',
  other: '# شكل',
};
const ELEMENTS: Forms = {
  zero: 'لا عناصر',
  one: 'عنصر واحد',
  two: 'عنصران',
  few: '# عناصر',
  many: '# عنصرًا',
  other: '# عنصر',
};

/** "عقدتان ووصلة واحدة", or empty for nothing. */
function counted(c: ElementCounts): string {
  const parts: string[] = [];
  if (c.nodes) parts.push(count(c.nodes, NODES));
  if (c.edges) parts.push(count(c.edges, EDGES));
  if (c.groups) parts.push(count(c.groups, GROUPS));
  const last = parts.pop() ?? '';
  return parts.length ? `${parts.join('، ')} و${last}` : last;
}

const SHAPE_NAMES: Readonly<Record<string, string>> = {
  rect: 'مستطيل',
  round: 'مستطيل بزوايا مستديرة',
  stadium: 'شكل كبسولة',
  diamond: 'معيّن',
  ellipse: 'شكل بيضاوي',
  circle: 'دائرة',
  hexagon: 'سداسي',
  parallelogram: 'متوازي أضلاع',
  cylinder: 'أسطوانة',
  document: 'مستند',
  note: 'ملاحظة',
  icon: 'أيقونة',
  lifeline: 'خط حياة',
  fragment: 'مقطع',
  bar: 'شريط',
  final: 'نهاية',
  sendSignal: 'إرسال إشارة',
  receiveSignal: 'استقبال إشارة',
  hourglass: 'ساعة رملية',
  predefined: 'عملية معرّفة مسبقًا',
  manualInput: 'إدخال يدوي',
  manualOp: 'عملية يدوية',
  delay: 'تأخير',
  display: 'عرض',
  storedData: 'بيانات مخزنة',
  internalStorage: 'تخزين داخلي',
  offPage: 'رابط إلى صفحة أخرى',
  merge: 'دمج',
  or: 'تفرّع «أو»',
  summing: 'نقطة جمع',
  card: 'بطاقة',
  tape: 'شريط مثقّب',
  multiDoc: 'مستندات',
  package: 'حزمة',
  component: 'مكوّن',
  lollipop: 'واجهة',
  socket: 'مقبس',
  boundary: 'حدود',
  control: 'تحكّم',
  entityCircle: 'كيان',
  triangle: 'مثلث',
  trapezoid: 'شبه منحرف',
  cross: 'علامة زائد',
  star: 'نجمة',
  cloud: 'سحابة',
  callout: 'فقاعة تعليق',
  step: 'خطوة',
  cube: 'مكعب',
  queue: 'طابور',
  arrowRight: 'سهم لليمين',
  arrowLeft: 'سهم لليسار',
  arrowBi: 'سهم مزدوج',
};

/** The editor's words in Arabic. */
export const EDITOR_AR: Labels = {
  canvas: 'محرر المخططات',
  canvasRole: 'محرر مخططات',
  selection: c => {
    const text = counted(c);
    return text ? `المحدد: ${text}` : 'لا شيء محدد';
  },
  editLabel: name => `تعديل نص ${name}`,
  editLineLabel: (from, to) => `تعديل نص الوصلة من ${from} إلى ${to}`,
  editTitle: name => `تعديل عنوان ${name}`,
  // Arabic keyboards print these keys in Latin letters, and products name
  // them as printed.
  fieldOpened: name =>
    `${name}: ‏Enter للحفظ، وShift+Enter لسطر جديد، وEscape للإلغاء.`,
  fieldSaved: 'تم الحفظ.',
  fieldUnchanged: 'لم يتغير شيء.',
  fieldCancelled: 'أُلغي التعديل.',
  clipboard: r => {
    if (r.status === 'too-large') return 'النص أطول من أن يُلصق.';
    if (r.status === 'unsupported')
      return r.detail
        ? `لا يمكن لصق مخططات ${r.detail} بعد.`
        : 'لا يمكن لصق هذا النوع من المخططات بعد.';
    if (r.status === 'failed')
      return r.detail ? `لم يُلصق شيء: ${r.detail}` : 'لم يُلصق شيء.';
    const what = counted(r) || 'لا شيء';
    const done = { copy: 'نُسخ', cut: 'قُص', paste: 'لُصق' }[r.operation];
    return `${done}: ${what}.`;
  },
  pasteNoDiagram: 'لا يوجد مخطط.',
  layoutFailed: 'تعذّر ترتيب المخطط.',
  added: shape => `أُضيف ${shape}.`,
  tools: {
    select: 'تحديد',
    connect: 'توصيل',
    'connect-many': 'توصيل متتابع',
    place: 'إضافة',
  },
  shape: name => SHAPE_NAMES[name] ?? 'شكل مخصص',
  commands: {
    addNode: 'إضافة عقدة',
    addRow: 'إضافة صف',
    addWaypoint: 'إضافة انحناءة',
    align: 'محاذاة',
    bringForward: 'تقديم خطوة',
    bringToFront: 'إحضار إلى المقدمة',
    clearWaypoints: 'إعادة تعيين المسار',
    connect: 'توصيل',
    connectSelected: 'توصيل المحدد',
    deleteElements: 'حذف',
    distribute: 'توزيع',
    duplicate: 'تكرار',
    frameSelection: 'إحاطة المحدد بإطار',
    group: 'تجميع',
    insertTemplate: 'إدراج قالب',
    moveBy: 'نقل',
    moveGroup: 'نقل إلى مجموعة',
    moveLayer: 'نقل الطبقة',
    moveWaypoint: 'نقل الانحناءة',
    paste: 'لصق',
    patch: 'تغيير',
    reconnect: 'إعادة التوصيل',
    relabel: 'إعادة التسمية',
    removeRow: 'حذف الصف',
    removeWaypoint: 'حذف الانحناءة',
    renameGroup: 'إعادة تسمية المجموعة',
    reorderLayer: 'إعادة ترتيب الطبقة',
    resize: 'تغيير الحجم',
    sendBackward: 'إرجاع خطوة',
    sendToBack: 'إرسال إلى الخلف',
    setBackground: 'تعيين الخلفية',
    setCollapsed: 'طي أو توسيع',
    setDirection: 'تعيين الاتجاه',
    setGrid: 'تعيين الشبكة',
    setGroup: 'تعيين المجموعة',
    setHidden: 'إخفاء أو إظهار',
    setLayout: 'تعيين التخطيط',
    setLocked: 'قفل أو إلغاء القفل',
    setMessageY: 'نقل الرسالة',
    setRow: 'تعديل الصف',
    setWaypoints: 'تعيين الانحناءات',
    styleSelection: 'تنسيق',
    ungroup: 'فك التجميع',
  },
};

const COLOURS: Readonly<Record<string, string>> = {
  teal: 'أزرق مخضر',
  indigo: 'نيلي',
  amber: 'كهرماني',
  rose: 'وردي',
  emerald: 'زمردي',
  slate: 'رمادي أردوازي',
  violet: 'بنفسجي',
  sky: 'سماوي',
};

const FONTS: Readonly<Record<string, string>> = {
  sans: 'خط بلا زوائد',
  serif: 'خط بزوائد',
  mono: 'خط ثابت العرض',
  rounded: 'خط مستدير',
};

const WEIGHTS: Readonly<Record<number, string>> = {
  400: 'عادي',
  500: 'متوسط',
  600: 'شبه عريض',
  700: 'عريض',
};

const ROUTINGS: Readonly<Record<string, string>> = {
  straight: 'مستقيم',
  orthogonal: 'متعامد',
  curved: 'منحنٍ',
};

const HEADS: Readonly<Record<string, string>> = {
  none: 'بلا طرف',
  solid: 'سهم',
  open: 'سهم مفتوح',
  triangle: 'مثلث مفرغ',
  diamond: 'معيّن مفرغ',
  diamondFilled: 'معيّن مصمت',
  circle: 'دائرة مفرغة',
  dot: 'نقطة',
  cross: 'علامة ضرب',
  bar: 'خط معترض',
  lollipop: 'دائرة صغيرة على الخط',
  one: 'واحد بالضبط',
  zeroOrOne: 'صفر أو واحد',
  oneOrMany: 'واحد أو أكثر',
  zeroOrMany: 'صفر أو أكثر',
};

const DIRECTIONS: Readonly<Record<string, string>> = {
  TB: 'من الأعلى إلى الأسفل',
  BT: 'من الأسفل إلى الأعلى',
  LR: 'من اليسار إلى اليمين',
  RL: 'من اليمين إلى اليسار',
};

const ALIGNS: Readonly<Record<string, string>> = {
  left: 'محاذاة إلى اليسار',
  centerX: 'محاذاة المراكز أفقيًا',
  right: 'محاذاة إلى اليمين',
  top: 'محاذاة إلى الأعلى',
  middleY: 'محاذاة المنتصفات عموديًا',
  bottom: 'محاذاة إلى الأسفل',
};

/** The kit's words in Arabic. */
export const UI_AR: UiLabels = {
  toolbar: 'أدوات التحرير',
  groupTools: 'الأدوات',
  groupHistory: 'السجل',
  groupArrange: 'الترتيب',
  undo: 'تراجع',
  redo: 'إعادة',
  lock: 'قفل',
  unlock: 'إلغاء القفل',
  palette: 'الأشكال',
  search: 'البحث في الأشكال',
  searchPlaceholder: 'ابحث عن شكل',
  noMatch: 'لا توجد أشكال مطابقة',
  shapesShown: n => count(n, SHAPES),
  zoom: 'التكبير',
  zoomIn: 'تكبير',
  zoomOut: 'تصغير',
  fit: 'ملاءمة',
  fitSelection: 'ملاءمة المحدد',
  percent: zoom => PERCENT.format(zoom),
  zoomLevel: percent => `مستوى التكبير ${percent}`,
  menu: n => (n === 0 ? 'لوحة الرسم' : count(n, ELEMENTS)),
  cut: 'قص',
  copy: 'نسخ',
  inspector: 'الخصائص',
  sectionText: 'النص',
  sectionShape: 'الشكل',
  sectionColour: 'اللون',
  sectionLine: 'الخط',
  sectionPlace: 'الحجم والموضع',
  sectionFrame: 'الإطار',
  sectionDiagram: 'المخطط',
  label: 'التسمية',
  title: 'العنوان',
  font: 'نوع الخط',
  fontSize: 'حجم النص',
  fontWeight: 'سماكة النص',
  shape: 'الشكل',
  icon: 'الأيقونة',
  radius: 'استدارة الزوايا',
  fill: 'التعبئة',
  stroke: 'الحد',
  textColour: 'لون النص',
  strokeWidth: 'عرض الخط',
  dashed: 'متقطع',
  routing: 'المسار',
  fromHead: 'طرف البداية',
  toHead: 'طرف النهاية',
  x: 'س',
  y: 'ص',
  width: 'العرض',
  height: 'الارتفاع',
  collapsed: 'مطوي',
  direction: 'الاتجاه',
  background: 'الخلفية',
  mixed: 'قيم مختلفة',
  byDefault: 'الافتراضي',
  noIcon: 'بلا أيقونة',
  colourName: key => COLOURS[key] ?? key,
  fontName: key => FONTS[key] ?? key,
  weightName: weight => WEIGHTS[weight] ?? NUMBER.format(weight),
  routingName: routing => ROUTINGS[routing] ?? routing,
  headName: head => HEADS[head] ?? head,
  directionName: direction => DIRECTIONS[direction] ?? direction,
  alignName: edge => ALIGNS[edge] ?? edge,
  distributeName: axis =>
    axis === 'h' ? 'توزيع متساوٍ أفقيًا' : 'توزيع متساوٍ عموديًا',
  hide: 'إخفاء',
  show: 'إظهار',
  layers: 'الطبقات',
  rename: name => `إعادة تسمية ${name}`,
};

/** The page's own words, in both languages. */
export interface PageWords {
  title: string;
  sample: string;
  /** The name of the other language, in that language. */
  language: string;
  viewer: string;
  editor: string;
  samples: Readonly<Record<string, string>>;
  /** The name of the page's own colour picker, given the field's. */
  picker(field: string): string;
}

export const PAGE_EN: PageWords = {
  title: 'Drawsmith editor with the kit',
  sample: 'Sample',
  language: 'العربية',
  viewer: 'The viewer',
  editor: 'The plain editor',
  samples: {},
  picker: field => `${field}: any colour`,
};

export const PAGE_AR: PageWords = {
  title: 'محرر Drawsmith مع عدة الواجهة',
  sample: 'المثال',
  language: 'English',
  viewer: 'العارض',
  editor: 'المحرر البسيط',
  samples: {
    architecture: 'البنية',
    checkout: 'مسار الدفع',
    k8s: 'مجموعات متداخلة',
    'services-200': '٢٠٠ خدمة',
    large: '٢٬٠٠٠ خدمة',
  },
  picker: field => `${field}: أي لون`,
};
