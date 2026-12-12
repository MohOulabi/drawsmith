// The engine's own dictionary (the canvas's words, its announcements and
// the names of its commands, tools and shapes) in Arabic, written in full,
// so a key added to it fails to compile here until it is translated. A
// host passes it to the editor as `labels`, beside the interface's own
// words in labels.tsx. Counts follow Arabic's six plural forms, through
// arabicCount, which every Arabic dictionary of the editor's uses.

import type { ElementCounts, Labels, StepWords } from '@drawsmith/react/edit';
import {
  AR_EDGES,
  AR_NODES,
  type ArabicForms,
  arabicCount,
  arabicNumber,
} from '@/lib/arabic-count';

const GROUPS: ArabicForms = {
  zero: 'لا مجموعات',
  one: 'مجموعة واحدة',
  two: 'مجموعتان',
  few: '# مجموعات',
  many: '# مجموعة',
  other: '# مجموعة',
};
const FRAMES: ArabicForms = {
  zero: 'لا إطارات',
  one: 'إطار واحد',
  two: 'إطاران',
  few: '# إطارات',
  many: '# إطارًا',
  other: '# إطار',
};
/** "عقدتان ووصلة واحدة", or empty for nothing. */
function counted(c: ElementCounts): string {
  const parts: string[] = [];
  if (c.nodes) parts.push(arabicCount(c.nodes, AR_NODES));
  if (c.edges) parts.push(arabicCount(c.edges, AR_EDGES));
  if (c.groups) parts.push(arabicCount(c.groups, GROUPS));
  if (c.frames) parts.push(arabicCount(c.frames, FRAMES));
  const last = parts.pop() ?? '';
  return parts.length ? `${parts.join('، ')} و${last}` : last;
}

/** What text that arrived added: "عدد العناصر المضافة ١٤: ٩ عقد و٥
 *  وصلات.", with the parts only when `parts` is true. */
function written(
  a: {
    readonly nodes: number;
    readonly edges: number;
    readonly groups: number;
  },
  parts: boolean
): string {
  const n = a.nodes + a.edges + a.groups;
  if (n === 0) return 'لم يُضف شيء.';
  const head = `عدد العناصر المضافة ${arabicNumber(n)}`;
  return parts ? `${head}: ${counted({ ...a, frames: 0 })}.` : `${head}.`;
}

/** Bends, as the subject of a verb. */
const BENDS: ArabicForms = {
  zero: 'لا انحناءات',
  one: 'انحناءة واحدة',
  two: 'انحناءتان',
  few: '# انحناءات',
  many: '# انحناءة',
  other: '# انحناءة',
};
/** Places, as the subject of a verb. */
const PLACES: ArabicForms = {
  zero: 'لا مواضع',
  one: 'موضع واحد',
  two: 'موضعان',
  few: '# مواضع',
  many: '# موضعًا',
  other: '# موضع',
};
/** Lines, after a preposition, in the genitive. */
const LINES_AFTER: ArabicForms = {
  zero: 'لا خطوط',
  one: 'خط واحد',
  two: 'خطين',
  few: '# خطوط',
  many: '# خطًا',
  other: '# خط',
};

/** An Auto layout step's words, with what it gave back when anything. */
function givenBack(done: string, w: StepWords): string {
  const parts: string[] = [];
  if (w.bends) parts.push(arabicCount(w.bends, BENDS));
  if (w.places) parts.push(arabicCount(w.places, PLACES));
  // The verb agrees with the first thing named: bends are feminine.
  const verb = w.bends ? 'أُعيدت' : 'أُعيد';
  return parts.length ? `${done}: ${verb} ${parts.join(' و')}` : done;
}

/** Elements counted after a verbal noun, in the genitive. */
const ELEMENTS_AFTER: ArabicForms = {
  zero: 'لا عناصر',
  one: 'عنصر واحد',
  two: 'عنصرين',
  few: '# عناصر',
  many: '# عنصرًا',
  other: '# عنصر',
};

/** One element by its name, else a count of them, as it reads after a
 *  verbal noun ("نقل ٣ عناصر"). */
function els(w: StepWords): string {
  return w.count === 1 && w.name
    ? w.name
    : arabicCount(w.count, ELEMENTS_AFTER);
}

const DIRECTIONS_AR: Readonly<Record<string, string>> = {
  TB: 'من الأعلى إلى الأسفل',
  BT: 'من الأسفل إلى الأعلى',
  LR: 'من اليسار إلى اليمين',
  RL: 'من اليمين إلى اليسار',
};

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
  text: 'نص',
  lifeline: 'خط حياة',
  fragment: 'مقطع',
  bar: 'شريط',
  initial: 'بداية',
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
  number: n => arabicNumber(n),
  selection: c => {
    const text = counted(c);
    return text ? `المحدد: ${text}` : 'لا شيء محدد';
  },
  groupSelected: n => `المحدد: مجموعة تضم ${arabicCount(n, ELEMENTS_AFTER)}`,
  regionSelected: name => `المحدد: ${name}`,
  inRegion: (selection, region) => `${selection}، في ${region}`,
  rowSelected: (place, rows, words) =>
    `المحدد: الصف ${arabicNumber(place)} من ${arabicNumber(rows)}${words ? `: ${words}` : '، فارغ'}`,
  mindMapRegion: 'خريطة ذهنية',
  sequenceRegion: 'تسلسل',
  layoutRegion: 'تخطيط',
  groupEntered: (n, selection) =>
    `داخل مجموعة تضم ${arabicCount(n, ELEMENTS_AFTER)}: ${selection}`,
  editLabel: name => `تعديل نص ${name}`,
  editLineLabel: (from, to) => `تعديل نص الوصلة من ${from} إلى ${to}`,
  editTitle: name => `تعديل عنوان ${name}`,
  // Arabic keyboards print these keys in Latin letters, and products name
  // them as printed.
  editCell: (row, cell, cells, name) =>
    cells > 1
      ? `تعديل الخانة ${arabicNumber(cell)} من الصف ${arabicNumber(row)} في ${name}`
      : `تعديل الصف ${arabicNumber(row)} في ${name}`,
  fieldOpened: name =>
    `${name}: ‏Enter للحفظ، وShift+Enter لسطر جديد، وEscape للإلغاء.`,
  cellOpened: name =>
    `${name}: ‏Enter للحفظ، وTab للخانة التالية، وEscape للإلغاء.`,
  cellClosed: 'الصندوق مقفل أو المحرر للقراءة فقط، فلا تُكتب صفوفه.',
  fieldSaved: 'تم الحفظ.',
  fieldUnchanged: 'لم يتغير شيء.',
  fieldCanceled: 'أُلغي التعديل.',
  fieldLink: 'عنوان الرابط',
  fieldLinkRefused:
    'هذا ليس رابطًا يحفظه المخطط: استخدم http أو https أو mailto أو مسارًا.',
  clipboard: r => {
    if (r.status === 'too-large') return 'النص أطول من أن يُلصق.';
    if (r.status === 'unsupported')
      return r.detail
        ? `لا يمكن لصق مخططات ${r.detail} بعد.`
        : 'لا يمكن لصق هذا النوع من المخططات بعد.';
    if (r.status === 'error')
      return r.detail ? `لم يُلصق شيء: ${r.detail}` : 'لم يُلصق شيء.';
    if (r.status === 'refused')
      return {
        copy: 'لم يُنسخ شيء.',
        cut: 'لم يُقص شيء.',
        paste: 'لم يُلصق شيء.',
      }[r.operation];
    const what = counted(r) || 'لا شيء';
    const done = { copy: 'نُسخ', cut: 'قُص', paste: 'لُصق' }[r.operation];
    return `${done}: ${what}.`;
  },
  pasteNoDiagram: 'لا يوجد مخطط.',
  layoutFailed: 'تعذّر ترتيب المخطط.',
  added: shape => `أُضيف ${shape}.`,
  tools: {
    select: 'تحديد',
    pan: 'تحريك العرض',
    text: 'نص',
    connect: 'توصيل',
    connectMany: 'توصيل متتابع',
    place: 'إضافة',
  },
  shape: name => SHAPE_NAMES[name] ?? 'شكل مخصص',
  commands: {
    addChild: 'إضافة فرع',
    addSibling: 'إضافة عقدة مجاورة',
    indent: 'نقل تحت العقدة السابقة',
    moveSibling: 'نقل بين العقد المجاورة',
    moveUnder: 'نقل تحت عقدة أخرى',
    outdent: 'رفع مستوى واحدًا',
    addConnectedNode: 'إضافة عقدة موصولة',
    addMessage: 'إضافة رسالة',
    addNode: 'إضافة عقدة',
    addRow: 'إضافة صف',
    addWaypoint: 'إضافة انحناءة',
    align: 'محاذاة',
    bringForward: 'تقديم خطوة',
    bringToFront: 'إحضار إلى أقصى المقدمة',
    clearWaypoints: 'مسح الانحناءات',
    connect: 'توصيل',
    connectSelected: 'توصيل المحدد',
    deleteElements: 'حذف',
    distribute: 'توزيع',
    duplicate: 'تكرار',
    frameSelection: 'إحاطة المحدد بإطار',
    group: 'تجميع',
    insertTemplate: 'إدراج قالب',
    matchSize: 'مطابقة الحجم',
    moveBy: 'نقل',
    moveGroup: 'نقل إلى مجموعة',
    moveLane: 'نقل المسار',
    moveLifeline: 'نقل خط الحياة',
    moveRow: 'نقل الصف',
    moveMessage: 'نقل الرسالة في الترتيب الزمني',
    reorderByOne: 'نقل العنصر مكانًا واحدًا',
    moveWaypoint: 'نقل الانحناءة',
    paste: 'لصق',
    patch: 'تغيير',
    reconnect: 'إعادة التوصيل',
    relabel: 'إعادة التسمية',
    removeRow: 'حذف الصف',
    removeWaypoint: 'حذف الانحناءة',
    relabelGroup: 'إعادة تسمية المجموعة',
    reorderElement: 'إعادة ترتيب العنصر',
    resize: 'تغيير الحجم',
    resizeBy: 'تكبير أو تصغير',
    rotate: 'تدوير',
    flip: 'قلب',
    resizeSelection: 'تغيير الحجم معًا',
    reverseEdge: 'عكس اتجاه الخط',
    mergeEnds: 'دمج الخطوط',
    separateEnds: 'فصل الخطوط',
    sendBackward: 'إرجاع خطوة',
    sendToBack: 'إرسال إلى أقصى الخلف',
    setBackdrop: 'إرسال خلف الخطوط أو إحضار أمامها',
    setBackground: 'تعيين الخلفية',
    setCollapsed: 'طي أو توسيع',
    setDirection: 'تعيين الاتجاه',
    setDocIcon: 'تعيين الأيقونة',
    setFrame: 'الرسم كإطار أو بدونه',
    setGrid: 'تعيين الشبكة',
    setGridSize: 'تعيين حجم الشبكة',
    setGroup: 'تعيين المجموعة',
    setHidden: 'إخفاء أو إظهار',
    setLabelAt: 'وضع التسمية',
    setLayout: 'تعيين التخطيط',
    setLocked: 'قفل أو إلغاء القفل',
    setRow: 'تعديل الصف',
    setStack: 'ترتيب عمودي أو أفقي أو إلغاؤه',
    setWaypoints: 'تعيين الانحناءات',
    styleSelection: 'تنسيق',
    autoLayout: 'تخطيط تلقائي',
    autoLayoutSelection: 'تخطيط المحدد تلقائيًا',
    tidy: 'ترتيب',
    tidySelection: 'ترتيب المحدد',
    toggleGrid: 'إظهار الشبكة أو إخفاؤها',
    ungroup: 'فك التجميع',
    addActivation: 'إضافة شريط تنشيط',
    moveActivation: 'نقل شريط التنشيط',
    resizeActivation: 'تغيير طول شريط التنشيط',
    addNote: 'إضافة ملاحظة',
    moveNote: 'نقل الملاحظة',
    addFragment: 'إحاطة بمقطع',
    setFragmentRange: 'تغيير ما يحويه المقطع',
    moveFragment: 'نقل المقطع',
    addSection: 'إضافة قسم',
    moveSection: 'نقل القسم',
    removeSection: 'حذف القسم',
    relabelSection: 'إعادة تسمية القسم',
    spaceLifelines: 'توزيع خطوط الحياة بالتساوي',
    alignLifelineTops: 'محاذاة رؤوس خطوط الحياة',
    setCreatedBy: 'تعيين بداية خط الحياة',
    setDestroyedBy: 'تعيين نهاية خط الحياة',
    tidySequence: 'ترتيب مخطط التسلسل',
    keepDrawnSpacing: 'إبقاء المسافات كما هي مرسومة',
  },
  actions: {
    undo: 'تراجع',
    redo: 'إعادة',
    selectAll: 'تحديد الكل',
    escape: 'إلغاء التحديد',
    stopStreaming: 'إيقاف الكتابة',
    selectConnected: 'تحديد المتصل',
    selectReachable: 'تحديد كل المتصل',
    selectFollowing: 'تحديد هذا وما بعده',
    copyStyle: 'نسخ التنسيق',
    pasteStyle: 'لصق التنسيق',
    selectContents: 'تحديد المحتوى',
    fitSelection: 'تكبير إلى التحديد',
    nextHandle: 'الانتقال إلى المقبض التالي',
    selectNodes: 'تحديد العقد فقط',
    selectEdges: 'تحديد الخطوط فقط',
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
  crossing: {
    behind: 'إرسال خلف الخطوط',
    front: 'إحضار أمام الخطوط',
  },
  styleCopied: 'تم نسخ التنسيق.',
  styleNotCopied: 'حدد عنصرًا واحدًا لنسخ تنسيقه.',
  autoLayoutNoRoom:
    'لا توجد مساحة لتخطيط المحدد في مكانه دون تغطية مجموعات أخرى.',
  autoLayoutLocked:
    'لا توجد مساحة لتخطيط المخطط حول العقد المقفلة دون أن تغطي إحدى المجموعات غيرها.',
  frameChanged: frame =>
    frame ? 'صارت إطارًا' : 'صارت مجموعة: لا يُرسم حولها شيء',
  bendsRemoved: (bends, lines) =>
    `حُذفت ${arabicCount(bends, BENDS)} من ${arabicCount(lines, LINES_AFTER)}`,
  steps: {
    stream: w =>
      typeof w.value === 'number'
        ? `كتابة ${arabicCount(w.value, ELEMENTS_AFTER)}`
        : 'جارٍ الكتابة…',
    addChild: w =>
      w.count ? `إضافة فرع إلى ${w.name || 'عقدة'}` : 'إضافة عقدة',
    addSibling: w => `إضافة عقدة بعد ${w.name || 'عقدة'}`,
    indent: w => `نقل ${els(w)} تحت العقدة السابقة`,
    moveSibling: w =>
      `نقل ${els(w)} ${w.value === 'before' ? 'إلى الأمام' : 'إلى الخلف'} بين العقد المجاورة`,
    moveUnder: w => `نقل ${w.name || 'عقدة'} تحت ${w.other || 'عقدة'}`,
    outdent: w => `رفع ${els(w)} مستوى واحدًا`,
    addConnectedNode: w => `إضافة عقدة موصولة بـ${w.name || 'عقدة'}`,
    addMessage: w =>
      `إضافة رسالة من ${w.name || 'خط حياة'} إلى ${w.other || 'خط حياة'}`,
    addNode: w => `إضافة ${w.name || 'عقدة'}`,
    addRow: w => `إضافة صف إلى ${w.name || 'صندوق'}`,
    addWaypoint: () => 'إضافة انحناءة',
    align: w => `محاذاة ${els(w)}`,
    autoLayout: w => givenBack('تخطيط المخطط تلقائيًا', w),
    autoLayoutSelection: w => givenBack(`تخطيط ${els(w)} تلقائيًا`, w),
    bringForward: w =>
      w.value === false
        ? `إحضار ${els(w)} أمام الخطوط`
        : `تقديم ${els(w)} خطوة`,
    bringToFront: w =>
      w.value === false
        ? `إحضار ${els(w)} أمام الخطوط`
        : `إحضار ${els(w)} إلى المقدمة`,
    clearWaypoints: w => `مسح انحناءات ${els(w)}`,
    connect: w => `توصيل ${w.name || 'عقدة'} بـ${w.other || 'عقدة'}`,
    connectSelected: w => `توصيل ${w.name || 'عقدة'} بـ${w.other || 'عقدة'}`,
    deleteElements: w => `حذف ${els(w)}`,
    distribute: w => `توزيع ${els(w)} بالتساوي`,
    duplicate: w => `تكرار ${els(w)}`,
    frameSelection: w => (w.count > 1 ? `إحاطة ${els(w)} بإطار` : 'إضافة إطار'),
    group: w => (w.count > 1 ? `تجميع ${els(w)}` : 'إنشاء مجموعة'),
    insertTemplate: () => 'إدراج قالب',
    matchSize: w => `مطابقة حجم ${els(w)}`,
    moveBy: w => `نقل ${els(w)}`,
    moveGroup: w => `نقل ${els(w)} في القائمة`,
    moveLane: w => `نقل ${w.name || 'المسار'} إلى موضع آخر بين المسارات`,
    moveLifeline: w =>
      w.value === 'joined'
        ? `نقل ${w.name || 'خط الحياة'} إلى داخل ${w.other || 'الإطار'}`
        : w.value === 'left'
          ? `نقل ${w.name || 'خط الحياة'} إلى خارج ${w.other || 'الإطار'}`
          : w.count > 1
            ? `نقل ${els(w)}`
            : w.value === 'kept'
              ? `نقل ${w.name || 'خط الحياة'}`
              : `نقل ${w.name || 'خط الحياة'} إلى موضع آخر`,
    moveRow: w =>
      w.value === 'before'
        ? `نقل صف في ${w.name || 'صندوق'} إلى الأعلى`
        : w.value === 'after'
          ? `نقل صف في ${w.name || 'صندوق'} إلى الأسفل`
          : `نقل صف في ${w.name || 'صندوق'}`,
    moveMessage: w =>
      w.count > 1
        ? `نقل ${els(w)}`
        : w.value === 'kept'
          ? `نقل ${w.name || 'الرسالة'}`
          : `نقل ${w.name || 'الرسالة'} إلى موضع آخر في الترتيب الزمني`,
    reorderByOne: w =>
      `نقل ${els(w)} ${w.value === 'up' ? 'إلى الأمام' : 'إلى الخلف'}`,
    moveWaypoint: () => 'نقل انحناءة',
    paste: w => `لصق ${els(w)}`,
    patch: w => `تغيير ${els(w)}`,
    reconnect: w =>
      w.value === 'along'
        ? `نقل طرف ${w.name || 'وصلة'} على طول جانبه`
        : `إعادة توصيل ${w.name || 'وصلة'}`,
    relabel: w =>
      w.value ? `إعادة التسمية إلى ${w.value}` : `مسح نص ${els(w)}`,
    removeRow: w => `حذف صف من ${w.name || 'صندوق'}`,
    removeWaypoint: () => 'حذف انحناءة',
    relabelGroup: w =>
      w.value ? `إعادة التسمية إلى ${w.value}` : `مسح عنوان ${els(w)}`,
    reorderElement: w => `إعادة ترتيب ${els(w)}`,
    resize: w =>
      w.value === undefined
        ? `تغيير حجم ${els(w)}`
        : `تغيير طول ذيل ${w.name || 'خط الحياة'}`,
    resizeBy: w => `تغيير حجم ${els(w)}`,
    rotate: w => `تدوير ${els(w)}`,
    flip: w => `قلب ${els(w)}`,
    resizeSelection: w => `تغيير حجم ${els(w)}`,
    reverseEdge: w => `عكس اتجاه ${els(w)}`,
    mergeEnds: w => `دمج ${arabicCount(w.count, LINES_AFTER)} في خط واحد`,
    separateEnds: w => `فصل ${arabicCount(w.count, LINES_AFTER)}`,
    sendBackward: w =>
      w.value === true ? `إرسال ${els(w)} خلف الخطوط` : `إرجاع ${els(w)} خطوة`,
    sendToBack: w =>
      w.value === true
        ? `إرسال ${els(w)} خلف الخطوط`
        : `إرسال ${els(w)} إلى الخلف`,
    setBackdrop: w =>
      w.value ? `إرسال ${els(w)} خلف الخطوط` : `إحضار ${els(w)} أمام الخطوط`,
    setBackground: () => 'تغيير الخلفية',
    setCollapsed: w => `${w.value ? 'طي' : 'توسيع'} ${els(w)}`,
    setDirection: w =>
      `تعيين الاتجاه ${DIRECTIONS_AR[String(w.value)] ?? w.value}`,
    setDocIcon: w => `تغيير أيقونة ${els(w)}`,
    setFrame: w =>
      w.value ? `رسم ${els(w)} كإطار` : `جعل ${els(w)} مجموعة غير مرسومة`,
    setGrid: w => (w.value === 'none' ? 'إخفاء الشبكة' : 'إظهار الشبكة'),
    setGridSize: w =>
      `تعيين حجم الشبكة إلى ${typeof w.value === 'number' ? arabicNumber(w.value) : w.value}`,
    setGroup: w =>
      w.value === 'reordered'
        ? `إعادة ترتيب ${els(w)}`
        : `تغيير إطار ${els(w)}`,
    setHidden: w => `${w.value ? 'إخفاء' : 'إظهار'} ${els(w)}`,
    setLabelAt: w =>
      w.value === null
        ? `إرجاع تسمية ${w.name || 'وصلة'} إلى مكانها التلقائي`
        : `وضع تسمية ${w.name || 'وصلة'}`,
    setLayout: () => 'تغيير التخطيط',
    setLocked: w => `${w.value ? 'قفل' : 'إلغاء قفل'} ${els(w)}`,
    setRow: w => `تعديل صف في ${w.name || 'صندوق'}`,
    setStack: w =>
      w.value === null
        ? `إلغاء ترتيب ${els(w)}`
        : w.value === 'across'
          ? `ترتيب ${els(w)} أفقيًا`
          : w.value === 'down'
            ? `ترتيب ${els(w)} عموديًا`
            : `تغيير المسافة في ${els(w)}`,
    setWaypoints: w => `تعديل مسار ${w.name || 'وصلة'}`,
    styleSelection: w => `تنسيق ${els(w)}`,
    tidy: () => 'ترتيب المخطط',
    tidySelection: w => `ترتيب ${els(w)}`,
    toggleGrid: () => 'تبديل الشبكة',
    ungroup: w => `فك تجميع ${els(w)} مع إبقاء ما فيه`,
    addActivation: () => 'إضافة شريط تنشيط',
    moveActivation: () => 'نقل شريط تنشيط',
    resizeActivation: () => 'تغيير طول شريط تنشيط',
    addNote: () => 'إضافة ملاحظة',
    moveNote: w => `نقل ${w.name || 'الملاحظة'}`,
    addFragment: w => `إحاطة ${els(w)} بمقطع`,
    setFragmentRange: w => `تغيير ما يحويه ${w.name || 'المقطع'}`,
    moveFragment: w => `نقل ${w.name || 'المقطع'}`,
    addSection: w => `إضافة قسم إلى ${w.name || 'المقطع'}`,
    moveSection: w => `نقل قسم في ${w.name || 'المقطع'}`,
    removeSection: w => `حذف قسم من ${w.name || 'المقطع'}`,
    relabelSection: w => `إعادة تسمية قسم في ${w.name || 'المقطع'}`,
    spaceLifelines: w => `توزيع ${els(w)} بالتساوي`,
    alignLifelineTops: w => `محاذاة رؤوس ${els(w)}`,
    setCreatedBy: w => `تغيير بداية ${w.name || 'خط الحياة'}`,
    setDestroyedBy: w => `تغيير نهاية ${w.name || 'خط الحياة'}`,
    tidySequence: () => 'ترتيب مخطط التسلسل',
    keepDrawnSpacing: () => 'إبقاء مسافات مخطط التسلسل كما هي مرسومة',
  },
  stepUnnamed: 'تعديل',
  streamStarted: 'يُكتب المخطط الآن.',
  streamComplete: a => `اكتمل المخطط. ${written(a, true)}`,
  streamStopped: a => `توقفت الكتابة. ${written(a, false)}`,
  moveLocked: 'العنصر مقفل، فلم يتحرك شيء.',
  moveRefused: 'هذا المكان غير مسموح به هنا.',
  resizeRefused: 'هذا الحجم غير مسموح به هنا.',
  connectionRefused: reason =>
    reason ? `لم يتم التوصيل: ${reason}` : 'لم يتم التوصيل.',
  mergeRefused: reason =>
    reason ? `لم تُدمج الخطوط: ${reason}.` : 'لم تُدمج الخطوط.',
  hints: {
    sides: { top: 'العلوي', right: 'الأيمن', bottom: 'السفلي', left: 'الأيسر' },
    automatic: 'تلقائي',
    onSide: side => `على الجانب ${side}`,
    fixed: (percent, side) =>
      `مثبّت عند ${arabicNumber(percent)}٪ من الجانب ${side}`,
    port: name => `عند المنفذ ${name}`,
    sideBack: 'أفلته على العقدة ليعود تلقائيًا',
    fixedBack: 'اسحبه إلى علامة المنتصف ليعود موضعه تلقائيًا',
    bends: n => `${arabicCount(n, BENDS)} بوضع يدوي`,
    bendsBack: 'مسح الانحناءات يعيدها',
    angle: degrees => `${arabicNumber(degrees)}°`,
    mergesWith: n => `يندمج مع ${arabicCount(n, LINES_AFTER)}`,
    samePoint: reason =>
      reason
        ? `على النقطة نفسها. لم يندمج: ${reason}.`
        : 'على النقطة نفسها. لم يندمج.',
  },
  mergeReasons: {
    off: 'التوصيل متوقف',
    'one-line': 'لم يُحدَّد إلا خط واحد',
    'no-shared-node': 'لا تشترك الخطوط في شكل',
    locked: 'الخط مقفل',
    'no-side': 'لا جانب للدمج عليه',
    mark: 'رؤوس الأسهم مختلفة',
    dash: 'نمط التقطيع مختلف',
    width: 'السماكة مختلفة',
    routing: 'الخطوط مرسومة بطرق مختلفة',
    'end-label': 'للطرف تسمية',
    layout: 'التخطيط يرسم هذه الخطوط بنفسه',
    'not-merged': 'الطرف غير مدموج',
    'named-port': 'الطرف على نقطة مسماة من الشكل',
    'by-itself': 'هذه الخطوط تندمج من تلقاء نفسها',
  },
  kinds: {
    mindmap: {
      label: 'خريطة ذهنية',
      words: {
        keysHelp:
          'خريطة ذهنية. يضيف مفتاح Tab فرعًا، ومفتاح Enter عقدة مجاورة، ومفتاح المسافة يطوي الفرع. للخروج من الخريطة اضغط Escape ثم Tab.',
      },
    },
    sequence: {
      label: 'مخطط تسلسل',
      words: {
        locked: 'العنصر مقفل، فلم يتغير مخطط التسلسل.',
        tail: 'الذيل',
        from: 'بداية الرسالة',
        to: 'نهاية الرسالة',
        tailLength: 'طول ذيل {name} {length}.',
        tailLengthOne: 'طول الذيل {length}.',
        stopsAt: 'يتوقف عند {name}',
        stopsHere: 'يتوقف هنا',
        firstRow: 'لا يمكن نقل الرسالة فوق الصف الأول.',
        lastRow: 'لا يمكن نقل الرسالة تحت الصف الأخير.',
        firstPlace: 'هذا أول خط حياة.',
        lastPlace: 'هذا آخر خط حياة.',
        joined: 'انضمت إلى {name}.',
        joinedOne: 'انضمت إلى مقطع.',
        left: 'خرجت من {name}.',
        leftOne: 'خرجت من مقطع.',
        goesTo: '«{message}» الآن إلى {lifeline}',
        comesFrom: '«{message}» الآن من {lifeline}',
        aMessage: 'الرسالة',
        aLifeline: 'خط حياة آخر',
        // The words of its plus buttons.
        addActivation: 'إضافة شريط تنشيط',
        wrap: 'إحاطة بمقطع',
        // The words of its parts and of what moving them says.
        barTop: 'بداية شريط التنشيط',
        barBottom: 'نهاية شريط التنشيط',
        noteSize: 'حجم الملاحظة',
        messageN: 'الرسالة {n}',
        barCovers: 'يغطي الآن من «{from}» إلى «{to}».',
        barCoversOne: 'يغطي الآن «{name}».',
        noteBefore: 'هي الآن قبل «{name}».',
        noteLast: 'هي الآن بعد آخر رسالة.',
        noteOver: 'هي الآن فوق {name}.',
        noteLeft: 'هي الآن إلى يسار {name}.',
        noteRight: 'هي الآن إلى يمين {name}.',
        fragmentTop: 'الحافة العليا للمقطع',
        fragmentBottom: 'الحافة السفلى للمقطع',
        sectionLine: 'خط القسم',
        aFragment: 'المقطع',
        holds: '{name} يضم الآن {n} رسائل.',
        holdsOne: '{name} يضم الآن رسالة واحدة.',
        keepsOne: '{name} يحتفظ برسالة واحدة',
        sectionAt: 'يبدأ القسم الآن عند «{name}».',
        sectionEmpty: 'القسم الآن فارغ، بعد آخر رسالة.',
        needsMessages: 'المقطع يحيط برسائل.',
        // The words of the context menu's rows.
        spaceEvenly: 'توزيع خطوط الحياة بالتساوي',
        alignTops: 'محاذاة رؤوس خطوط الحياة',
        tidyParts: 'ترتيب المحدد',
        tidyAll: 'ترتيب المخطط',
        // The words of the inspector's rows.
        place: 'الموضع والحجم',
        'header-size': 'حجم الرأس',
        'reset-header-size': 'إعادة حجم الرأس التلقائي',
        'reset-tail': 'إعادة طول الذيل التلقائي',
        'space-before': 'المسافة قبله',
        'reset-space-before': 'إعادة المسافة التلقائية قبله',
        'header-drop': 'نزول الرأس',
        'reset-header-drop': 'إعادة الرأس إلى الصف العلوي',
        message: 'الرسالة',
        messageType: 'الرسالة',
        sync: 'استدعاء',
        async: 'غير متزامنة',
        return: 'رد',
        'space-above': 'المسافة فوقها',
        'reset-space-above': 'إعادة المسافة التلقائية فوقها',
        loopSide: 'جهة الحلقة',
        loopRight: 'يمين',
        loopLeft: 'يسار',
      },
    },
  },
};
