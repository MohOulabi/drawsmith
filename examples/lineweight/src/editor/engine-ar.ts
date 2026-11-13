// The editor's own dictionary in Arabic, written in full, so a key added
// to it fails to compile here until it is translated. Counts follow
// Arabic's six plural forms, which Intl.PluralRules('ar') tells apart.

import type { ElementCounts, Labels } from '@drawsmith/react/edit';

const PLURAL = new Intl.PluralRules('ar');
const NUMBER = new Intl.NumberFormat('ar');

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
  fieldCanceled: 'أُلغي التعديل.',
  clipboard: r => {
    if (r.status === 'too-large') return 'النص أطول من أن يُلصق.';
    if (r.status === 'unsupported')
      return r.detail
        ? `لا يمكن لصق مخططات ${r.detail} بعد.`
        : 'لا يمكن لصق هذا النوع من المخططات بعد.';
    if (r.status === 'error')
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
    connectMany: 'توصيل متتابع',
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
    setGridSize: 'تعيين حجم الشبكة',
    setGroup: 'تعيين المجموعة',
    setHidden: 'إخفاء أو إظهار',
    setLayout: 'تعيين التخطيط',
    setLocked: 'قفل أو إلغاء القفل',
    setMessageY: 'نقل الرسالة',
    setRow: 'تعديل الصف',
    setWaypoints: 'تعيين الانحناءات',
    styleSelection: 'تنسيق',
    autoLayout: 'تخطيط تلقائي',
    autoLayoutSelection: 'تخطيط المحدد تلقائيًا',
    tidy: 'ترتيب',
    tidySelection: 'ترتيب المحدد',
    toggleGrid: 'إظهار الشبكة أو إخفاؤها',
    ungroup: 'فك التجميع',
  },
  actions: {
    undo: 'تراجع',
    redo: 'إعادة',
    delete: 'حذف',
    selectAll: 'تحديد الكل',
    escape: 'إلغاء التحديد',
    selectConnected: 'تحديد المتصل',
    selectReachable: 'تحديد كل المتصل',
    copyStyle: 'نسخ التنسيق',
    pasteStyle: 'لصق التنسيق',
    selectNext: 'تحديد التالي',
    selectPrevious: 'تحديد السابق',
    extendNext: 'إضافة التالي إلى التحديد',
    extendPrevious: 'إضافة السابق إلى التحديد',
    selectLeft: 'تحديد ما على اليسار',
    selectRight: 'تحديد ما على اليمين',
    selectUp: 'تحديد ما فوق',
    selectDown: 'تحديد ما تحت',
    selectInside: 'تحديد ما بالداخل',
    selectOutside: 'تحديد ما يحيط به',
    followEdge: 'اتباع الخط',
  },
  lineName: (from, to) => `${from} إلى ${to}`,
  styleCopied: 'تم نسخ التنسيق.',
  styleNotCopied: 'حدد عنصرًا واحدًا لنسخ تنسيقه.',
  autoLayoutNoRoom:
    'لا توجد مساحة لتخطيط المحدد في مكانه دون تغطية مجموعات أخرى.',
  autoLayoutLocked:
    'لا توجد مساحة لتخطيط المخطط حول العقد المقفلة دون أن تغطي إحدى المجموعات غيرها.',
};
