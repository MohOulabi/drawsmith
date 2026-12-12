// The interface's own words in Arabic, every key written, for a page that
// passes them as `editorLabels`. Counts go through arabicCount, which the
// engine's Arabic words use too.

import { COLOUR_PICKER_LABELS_AR } from '@/components/colour-picker';
import type {
  EditorLabels,
  ExportNote,
  ImportNote,
} from '@/components/editor/labels';
import { PIGMENT_NAMES_AR } from '@/components/swatch-picker';
import {
  AR_EDGES,
  AR_NODES,
  type ArabicForms,
  arabicCount,
  arabicNumber,
} from '@/lib/arabic-count';

/** Lines, after «مع». */
const LINES_AFTER: ArabicForms = {
  one: 'خط واحد',
  two: 'خطين',
  few: '# خطوط',
  many: '# خطًا',
  other: '# خط',
};

/** Nodes counted after a noun, in the genitive. */
const AR_NODES_OF: ArabicForms = { ...AR_NODES, two: 'عقدتين' };

/** Shapes, as the subject of a sentence. */
const AR_SHAPES: ArabicForms = {
  one: 'شكل واحد',
  two: 'شكلان',
  few: '# أشكال',
  many: '# شكلًا',
  other: '# شكل',
};

/** Elements, as the subject of a sentence. */
const AR_ELEMENTS: ArabicForms = {
  one: 'عنصر واحد',
  two: 'عنصران',
  few: '# عناصر',
  many: '# عنصرًا',
  other: '# عنصر',
};

/** Elements, as what a verb leaves out. */
const AR_ELEMENTS_LEFT: ArabicForms = {
  one: 'عنصرًا واحدًا',
  two: 'عنصرين',
  few: '# عناصر',
  many: '# عنصرًا',
  other: '# عنصر',
};

/** Fields, as what a verb leaves out. */
const AR_FIELDS_LEFT: ArabicForms = {
  one: 'حقلًا واحدًا',
  two: 'حقلين',
  few: '# حقول',
  many: '# حقلًا',
  other: '# حقل',
};

/** Times something happens, as the subject of a sentence. */
const AR_TIMES: ArabicForms = {
  one: 'مرة واحدة',
  two: 'مرتان',
  few: '# مرات',
  many: '# مرة',
  other: '# مرة',
};

/** Pages, layers and labels, as counted in a sentence. */
const AR_PAGES: ArabicForms = {
  one: 'صفحة واحدة',
  two: 'صفحتان',
  few: '# صفحات',
  many: '# صفحةً',
  other: '# صفحة',
};
const AR_LAYERS: ArabicForms = {
  one: 'طبقة واحدة',
  two: 'طبقتان',
  few: '# طبقات',
  many: '# طبقةً',
  other: '# طبقة',
};
const AR_LABELS: ArabicForms = {
  one: 'تسمية واحدة',
  two: 'تسميتان',
  few: '# تسميات',
  many: '# تسميةً',
  other: '# تسمية',
};

/** A value as written, between Arabic quotation marks. */
function quoted(text: string | undefined): string {
  return `«${text ?? ''}»`;
}

/** A format's name as people know it. */
function formatName(format: ImportNote['format']): string {
  return format === 'drawio'
    ? 'draw.io'
    : format === 'plantuml'
      ? 'PlantUML'
      : format === 'json'
        ? 'JSON'
        : 'Mermaid';
}

/** Where a repair of a JSON document was made, when it says. */
function at(note: ImportNote): string {
  return note.path ? ` (${note.path})` : '';
}

/** Every reader's warnings in Arabic, one entry for each code: draw.io's,
 *  Mermaid's, PlantUML's and a JSON document's repairs. A code two readers
 *  share means the same in both. */
const IMPORT_NOTES_AR: EditorLabels['importWarningCodes'] = {
  // draw.io, and codes it shares with the text readers.
  'approximate-shape': n =>
    n.given
      ? `رُسم الشكل ${quoted(n.given)} بأقرب شكل مدمج${n.drawnAs ? `، ${n.drawnAs}` : ''}`
      : 'رُسم الشكل بأقرب شكل في المستند',
  'unknown-shape': n =>
    n.given
      ? `الشكل ${quoted(n.given)} ليس من أشكال Drawsmith، فرُسم مستطيلًا`
      : `اسم الشكل ليس من أشكال ${formatName(n.format)}، فرُسم مستطيلًا`,
  'image-not-carried': () => 'لم تُنقل صورته، فرُسم مستطيلًا عاديًا',
  'approximate-container': n =>
    `يضم أشكالًا أخرى، فرُسم شكله ${quoted(n.given)} إطارًا`,
  'style-dropped': n =>
    n.given ? `لم يُنقل من تنسيقه ${quoted(n.given)}` : 'لم يُنقل بعض تنسيقه',
  'invalid-value': n =>
    n.given
      ? `تعذّرت قراءة القيمة ${quoted(n.given)}، فاستُعملت القيمة الافتراضية`
      : 'تعذّرت قراءة قيمة، فاستُعملت القيمة الافتراضية',
  'formatting-reduced': () => 'اختُصرت تسميات HTML إلى نصها وفواصل أسطرها',
  truncated: n => `نص أطول مما يسمح به المستند، فقُصّ${at(n)}`,
  'approximate-head': n =>
    n.given && n.drawnAs
      ? `رُسم رأس السهم ${quoted(n.given)} بأقرب رأس مدمج، ${n.drawnAs}`
      : n.given
        ? `رأس السهم ${quoted(n.given)} ليس من رؤوس Drawsmith، فرُسم الرأس الافتراضي`
        : 'رُسم طرف الخط بأقرب رأس في المستند',
  'approximate-routing': n =>
    `رُسم نمط الخط ${quoted(n.given)} بأقرب توجيه، ${n.drawnAs ?? ''}`,
  'connection-point-dropped': () =>
    'لم تُحفظ نقطة اتصاله الثابتة، ويختار الموجّه موضع اتصاله',
  'free-end': () =>
    'أحد طرفيه أو كلاهما غير متصل بشكل، وخط Drawsmith يحتاج إلى ذلك، فتُرك',
  'end-moved': () => 'أحد طرفيه على صف من صندوق، فوُصل بالصندوق نفسه',
  'labels-joined': n =>
    `فيه ${arabicCount(n.count ?? 2, AR_LABELS)} في موضع واحد، فجُمعت في تسمية واحدة`,
  'layers-flattened': n =>
    `في الصفحة ${arabicCount(n.count ?? 2, AR_LAYERS)}، وقُرئت كلها طبقةً واحدة بترتيبها`,
  'other-pages': n =>
    `في الملف ${arabicCount(n.count ?? 2, AR_PAGES)}، وقُرئت منها ${quoted(n.page)} وحدها`,
  'page-not-found': n =>
    `ليس في الملف صفحة ${quoted(n.page)}، فقُرئت الصفحة الأولى`,
  'page-unreadable': n => `الصفحة ${quoted(n.page)} مضغوطة وتعذّرت قراءتها`,
  'malformed-xml': n =>
    n.page
      ? `تنتهي الصفحة ${quoted(n.page)} قبل أوانها أو لا تتطابق وسومها، وقُرئ منها ما أمكن`
      : 'ينتهي الملف قبل أوانه أو لا تتطابق وسومه، وقُرئ منه ما أمكن',
  'duplicate-id': n =>
    n.format === 'drawio'
      ? 'لخليتين المعرّف نفسه، فأُعطيت الثانية معرّفًا آخر'
      : 'عُرّف المعرّف نفسه مرتين، فدُمج الثاني في الأول أو تُرك',
  'renamed-id': n =>
    n.format === 'json'
      ? `غُيّر معرّف أطول مما يسمح به المستند أو مكرر${at(n)}`
      : 'غُيّر معرّف أطول مما يسمح به المستند أو مكرر',
  'parent-cycle': () => 'يقع داخل نفسه عبر من يضمه، فقُرئ في المستوى الأعلى',
  'unsafe-link': () => 'الرابط ليس http أو https أو mailto أو نسبيًا، فتُرك',
  'extra-links': () =>
    'له أكثر من رابط، فصار الأول رابطه وبقيت الروابط الأخرى على كلماتها',
  'unsupported-feature': n =>
    `فيه من ${formatName(n.format)} ما لا يحمله المستند، فلم يُنقل كما هو`,
  'value-clamped': () => 'موضع أو حجم يتجاوز حدود المستند، فأُعيد إلى داخلها',
  'too-many-warnings': n =>
    `لم تُعرض بقية التنبيهات، وعددها ${arabicNumber(n.count ?? 0)}`,
  'internal-error': () => 'تعثّر القارئ في شيء كان عليه أن يقرأه',
  // Mermaid and PlantUML.
  'empty-input': () => 'لا يوجد نص',
  'no-diagram': n => `لم يُعثر على بداية مخطط ${formatName(n.format)}`,
  'unsupported-diagram': n =>
    `هذا النوع من مخططات ${formatName(n.format)} لا يُرسم بعد`,
  'text-outside-diagram': () => 'تُرك نص خارج المخطط',
  'invalid-line': () => 'هذا السطر ليس من عبارات هذا المخطط، فتُرك',
  'foreign-syntax': () => 'هذا السطر بصيغة نوع آخر من المخططات، فتُرك',
  'unclosed-block': () => 'كتلة لم تُغلق، فأغلقها القارئ بنفسه',
  'unexpected-end': () => 'علامة إغلاق لا تقابلها كتلة مفتوحة',
  'unclosed-bracket': () => 'قوس لم يُغلق، فأغلقه القارئ بنفسه',
  'unterminated-string': () => 'نص بين علامتي تنصيص لم يُغلق',
  'non-standard-case': () => 'كلمة بحالة أحرف غير معتادة، وقُرئت كما يُقصد بها',
  'ignored-config': () => 'إعداد في النص لم يُطبّق',
  'misplaced-section': () => 'قسم في غير موضعه، فقُرئ قسمًا جديدًا',
  'second-root': () =>
    'للمخطط جذر واحد، وهذا السطر لا يقع تحته كما ينبغي، فقُرئ على أقرب وجه',
  'mixed-indentation': () => 'بعض الأسطر تبدأ بمسافات وبعضها بعلامات جدولة',
  'unspaced-colon': () =>
    'نقطتان بلا مسافة بعدهما، فقُرئ السطر فترة واحدة دون أحداث',
  'flattened-nesting': () =>
    'تداخل أعمق مما يحمله هذا النوع، فقُرئ في مستوى واحد',
  preprocessor: () => 'لم يُنفّذ سطر المعالج المسبق، ولا يُجلب شيء أبدًا',
  'unsupported-style': () => 'تنسيق لا مكان له في المستند، فتُرك',
  'unknown-class': () => 'صنف مستعمل لم يُعرّف',
  'unknown-target': () => 'يشير إلى ما ليس في المخطط',
  'formatting-dropped': () => 'أُزيل تنسيق من تسمية',
  'unknown-entity': () => 'رمز لا يعرفه القارئ، فبقي نصًا كما كُتب',
  'approximate-position': () => 'وُضع في أقرب ما يستطيعه المستند من موضعه',
  'empty-block': () => 'كتلة لا رسائل فيها، فلا يجد التخطيط ما يضعها مقابله',
  'unmatched-activation': () => 'إنهاء تنشيط لا يقابله تنشيط مفتوح',
  'undeclared-participant': () =>
    'مشارك ذُكر أول مرة في رسالة، والمخطط يعرّف مشاركيه الآخرين',
  'unknown-field': () => 'حقل لا يعرفه هذا العنصر، فبقي صفًا في صندوقه',
  'reader-not-loaded': () => 'تعذّر تحميل قارئ هذا النوع، فلم يُقرأ شيء',
  // A JSON document's repairs.
  'invalid-input': () => 'ليس هذا مستندًا، فقُرئ مستند فارغ',
  'added-version': () => 'لا إصدار فيه، فقُرئ مستندًا من الإصدار 1',
  'unsupported-version': () =>
    'إصداره ليس 1، فقُرئ على قدر ما يمكن وحُفظ الأصل تحت meta',
  'added-field': n => `أُضيف حقل مطلوب كان ناقصًا${at(n)}`,
  converted: n => `قُرئ خطأ شائع على ما يُقصد به${at(n)}`,
  'kept-unknown-field': n => `نُقل حقل لا يعرفه هذا الإصدار إلى meta${at(n)}`,
  'kept-unknown-value': n =>
    `نُقلت قيمة لا يعرفها هذا الإصدار إلى meta، فأخذ الحقل قيمته الافتراضية${at(n)}`,
  'lifted-kept-value': n => `أُعيدت قيمة محفوظة تحت meta إلى موضعها${at(n)}`,
  'dropped-kept-value': n => `تُركت قيمة محفوظة تحت meta لم تعد صالحة${at(n)}`,
  'dropped-value': n =>
    `تُركت قيمة من نوع أو شكل أو مدى خاطئ، فأخذ الحقل قيمته الافتراضية${at(n)}`,
  'dropped-element': n => `تُرك ما ليس عنصرًا${at(n)}`,
  'dropped-edge': n => `تُرك خط لا يصل بين عنصرين موجودين${at(n)}`,
  'dropped-reference': n => `تُركت إشارة لا تسمّي ما يناسبها${at(n)}`,
  'broke-group-cycle': n =>
    `تداخلت المجموعات في حلقة، فتُرك أحد روابطها${at(n)}`,
  'dropped-position': n =>
    `لم يكن له إلا إحداثي واحد صالح، فتُرك الاثنان ويضعه التخطيط${at(n)}`,
  'dropped-bounds': n => `تُرك حجم أو موضع لا يصلح${at(n)}`,
  'dropped-range': n => `تُرك مدى لا يصلح${at(n)}`,
  'minted-id': n => `أُعطي عنصر بلا معرّف معرّفًا${at(n)}`,
  'repaired-meta': n => `أُصلحت بيانات تحت meta لا تُحفظ كما هي${at(n)}`,
  'refitted-runs': n =>
    `لم يطابق تنسيق النص نصَّه، فضُبط على ما بقي منه أو تُرك${at(n)}`,
  'dropped-forbidden-key': n => `تُرك مفتاح لا يُسمح به${at(n)}`,
  'too-many-notes': n =>
    `لم تُعرض بقية الملاحظات${n.count === undefined ? '' : `، وعددها ${arabicNumber(n.count)}`}`,
};

/** The element a writer's warning is about, after its sentence. */
function on(note: ExportNote): string {
  return note.id === undefined ? '' : `: ${quoted(note.id)}`;
}

/** Every writer's warnings in Arabic, one entry for each code: draw.io's
 *  and Mermaid's. */
const EXPORT_NOTES_AR: EditorLabels['exportWarningCodes'] = {
  'written-as': () => 'كُتب المستند بنوع من مخططات Mermaid غير الذي يسمّيه نوعه',
  dropped: n =>
    `تُرك ما لا مكان له في ${n.format === 'drawio' ? 'draw.io' : 'Mermaid'}${n.id === undefined ? '' : `، وأوله في ${quoted(n.id)}`}`,
  approximate: n =>
    `كُتب بأقرب ما في ${n.format === 'drawio' ? 'draw.io' : 'Mermaid'}${n.id === undefined ? '' : `، وأوله في ${quoted(n.id)}`}`,
  'stand-in': n =>
    n.given && n.drawnAs
      ? `لا يرسم draw.io الشكل ${quoted(n.given)}، فكُتبت عقده ${quoted(n.drawnAs)}`
      : `كُتب شكل من أشكالك ببديله المدمج${on(n)}`,
  'renamed-id': n => `استُبدل معرّف لا يصلح في Mermaid${on(n)}`,
  skipped: n => `تُرك عنصر لا يمكن كتابته${on(n)}`,
  'not-reimported': n =>
    `كُتب كما تحمله الصيغة، لكن قراءته من جديد تعطي غيره${on(n)}`,
  'internal-error': () => 'تعثّر الكاتب في هذا المخطط',
};

/** Names as a list in Arabic: `أ`، `أ و ب`، `أ، ب و ج`. */
function listAr(names: readonly string[]): string {
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join('، ')} و${names[names.length - 1]}`;
}

/** The interface's words in Arabic, for a page that passes them as
 *  `editorLabels`. */
export const EDITOR_LABELS_AR: EditorLabels = {
  documentBar: 'المستند',
  toolRail: 'الأدوات والأشكال',
  lists: 'القوائم',
  panels: 'اللوحات',
  showLists: 'القوائم',
  showPanels: 'اللوحات',
  groupHistory: 'السجل',
  groupArrange: 'الترتيب',
  groupTools: 'الأدوات',
  groupShapes: 'الأشكال',
  alignLeft: 'محاذاة الحواف اليسرى',
  alignCenter: 'محاذاة المراكز',
  alignRight: 'محاذاة الحواف اليمنى',
  alignTop: 'محاذاة الحواف العليا',
  alignMiddle: 'محاذاة المنتصفات',
  alignBottom: 'محاذاة الحواف السفلى',
  distributeAcross: 'توزيع متساوٍ أفقيًا',
  distributeDown: 'توزيع متساوٍ عموديًا',
  matchWidth: 'مطابقة العرض',
  matchHeight: 'مطابقة الارتفاع',
  grid: 'الالتقاط إلى الشبكة',
  snap: 'الالتقاط',
  textView: 'Mermaid',
  commands: 'الأوامر',
  export: 'تصدير',
  moreShapes: 'أشكال أخرى',
  nodePicker: 'إضافة عقدة هنا',
  connectRight: 'إضافة عقدة موصولة إلى اليمين',
  connectLeft: 'إضافة عقدة موصولة إلى اليسار',
  connectAbove: 'إضافة عقدة موصولة في الأعلى',
  moveEarlier: 'نقل لأعلى بين العقد المجاورة',
  moveLater: 'نقل لأسفل بين العقد المجاورة',
  addLane: 'إضافة مسار',
  laneEarlier: 'تقديم المسار خطوة',
  laneLater: 'تأخير المسار خطوة',
  addInside: 'إضافة بداخله',
  addNext: 'إضافة التالي',
  turnEarlier: 'تقديم في الترتيب',
  turnLater: 'تأخير في الترتيب',
  connectBelow: 'إضافة عقدة موصولة في الأسفل',
  searchShapes: 'ابحث عن شكل',
  noShapes: 'لا يوجد شكل بهذا الاسم.',
  shapesFound: n =>
    n === 0
      ? 'لم يُعثر على أي شكل'
      : arabicCount(n, {
          one: 'شكل واحد',
          two: 'شكلان',
          few: '# أشكال',
          many: '# شكلًا',
          other: '# شكل',
        }),
  shapeCategories: {
    basic: 'أساسية',
    flowchart: 'المخطط الانسيابي',
    state: 'الحالات والأنشطة',
    uml: 'UML',
    general: 'عامة',
    custom: 'أشكالك',
  },
  zoom: 'التكبير',
  zoomIn: 'تكبير',
  zoomOut: 'تصغير',
  zoomLevel: p => `التكبير ${p}`,
  percent: z => `${Math.round(z * 100)}%`,
  fit: 'ملاءمة العرض',
  zoomActual: 'الحجم الفعلي',
  labelPlace: 'مكان التسمية',
  labelPlaceAutomatic: 'تلقائي',
  labelPlaceSet: 'محدد يدويًا',
  reset: 'إعادة الضبط',
  resetLabelPlace: 'إعادة مكان التسمية التلقائي',
  menu: n =>
    n === 0
      ? 'اللوحة'
      : arabicCount(n, {
          one: 'العنصر المحدد',
          two: 'العنصران المحددان',
          few: '# عناصر محددة',
          many: '# عنصرًا محددًا',
          other: '# عنصر محدد',
        }),
  cut: 'قص',
  copy: 'نسخ',
  colour: 'اللون',
  pigments: PIGMENT_NAMES_AR,
  palette: 'لوحة الأوامر',
  paletteHint: 'ابحث عن أمر لتنفيذه.',
  searchCommands: 'ابحث في الأوامر',
  noCommands: 'لا يوجد أمر بهذا الاسم.',
  commandsFound: n =>
    n === 0
      ? 'لم يُعثر على أي أمر'
      : arabicCount(n, {
          one: 'أمر واحد',
          two: 'أمران',
          few: '# أوامر',
          many: '# أمرًا',
          other: '# أمر',
        }),
  commandGroups: {
    edit: 'التحرير',
    select: 'التحديد',
    arrange: 'الترتيب',
    layout: 'التخطيط',
    lines: 'الخطوط',
    tools: 'الأدوات',
    view: 'العرض',
    more: 'المزيد',
  },
  flowDown: 'الاتجاه إلى الأسفل',
  flowUp: 'الاتجاه إلى الأعلى',
  flowRight: 'الاتجاه إلى اليمين',
  flowLeft: 'الاتجاه إلى اليسار',
  straightLines: 'خطوط مستقيمة',
  squareLines: 'خطوط بزوايا قائمة',
  curvedLines: 'خطوط منحنية',
  autoLayoutDown: 'ترتيب تلقائي إلى الأسفل',
  autoLayoutUp: 'ترتيب تلقائي إلى الأعلى',
  autoLayoutRight: 'ترتيب تلقائي إلى اليمين',
  autoLayoutLeft: 'ترتيب تلقائي إلى اليسار',
  escapeKey: 'esc',
  count: n => arabicNumber(n),
  mixed: 'مختلطة',
  byDefault: 'افتراضي',
  inspector: 'المفتّش',
  kindLine: (kind, shape) =>
    `${
      {
        node: 'عقدة',
        edge: 'وصلة',
        frame: 'إطار',
        group: 'مجموعة',
        region: 'منطقة',
      }[kind]
    }${shape ? ` · ${shape}` : ''}`,
  selectedCount: n =>
    arabicCount(n, {
      one: 'عنصر واحد محدد',
      two: 'عنصران محددان',
      few: '# عناصر محددة',
      many: '# عنصرًا محددًا',
      other: '# عنصر محدد',
    }),
  severalKinds: 'التحديد',
  diagram: 'المخطط',
  label: 'التسمية',
  frameTitle: 'العنوان',
  shape: 'الشكل',
  otherShapes: 'أشكال أخرى',
  placeAndSize: 'الموضع والحجم',
  rows: 'الصفوف',
  stereotype: 'القالب النمطي',
  rowPart: n => `الجزء ${arabicNumber(n)}`,
  attributes: 'السمات',
  methods: 'الدوال',
  rowColumn: (role, n) =>
    role === 'text'
      ? `العمود ${arabicNumber(n)}`
      : {
          key: 'المفتاح',
          name: 'الاسم',
          type: 'النوع',
          comment: 'التعليق',
        }[role],
  rowLine: (row, count) =>
    `الصف ${arabicNumber(row)} من ${arabicNumber(count)}`,
  rowCell: (column, row, count) =>
    `${column}، الصف ${arabicNumber(row)} من ${arabicNumber(count)}`,
  noKey: 'بلا مفتاح',
  visibility: 'الظهور',
  visibilities: {
    none: 'بلا علامة',
    public: 'عام',
    private: 'خاص',
    protected: 'محمي',
    package: 'ضمن الحزمة',
  },
  member: 'العضو',
  moveRowUp: 'نقل الصف لأعلى',
  moveRowDown: 'نقل الصف لأسفل',
  deleteRow: 'حذف الصف',
  addRow: 'إضافة صف',
  addPart: 'إضافة جزء',
  cannotTurn: {
    off: 'تدوير العقد وقلبها مُعطَّل في هذا المحرر.',
    sequence: 'عقد مخطط التسلسل يضعها المخطط، فلا يمكن تدويرها.',
    mindmap: 'عقد الخريطة الذهنية تضعها الخريطة، فلا يمكن تدويرها.',
    'host-layout': 'عقد هذا المخطط يضعها تخطيطه، فلا يمكن تدويرها.',
    bar: 'لا يمكن تدوير شريط التفرّع أو الدمج.',
    stack: 'العقدة في ترتيب عمودي أو أفقي يضعها الترتيب، فلا يمكن تدويرها.',
    locked: 'لا يمكن تدوير عقدة مقفلة.',
  },
  cannotTurnSome: n =>
    arabicCount(n, {
      one: 'عقدة واحدة في التحديد لا يمكن تدويرها.',
      two: 'عقدتان في التحديد لا يمكن تدويرهما.',
      few: '# عقد في التحديد لا يمكن تدويرها.',
      many: '# عقدة في التحديد لا يمكن تدويرها.',
      other: '# عقدة في التحديد لا يمكن تدويرها.',
    }),
  angle: 'الزاوية',
  degree: '°',
  resetAngle: 'إعادة ضبط الزاوية',
  turnLeft: 'تدوير ربع دورة عكس عقارب الساعة',
  turnRight: 'تدوير ربع دورة مع عقارب الساعة',
  flipAcross: 'قلب أفقيًا',
  flipDown: 'قلب رأسيًا',
  placeX: 'الموضع الأفقي',
  placeY: 'الموضع العمودي',
  width: 'العرض',
  height: 'الارتفاع',
  axisX: 'X',
  axisY: 'Y',
  axisW: 'W',
  axisH: 'H',
  outline: 'الحدّ الخارجي',
  fill: 'التعبئة',
  gradient: 'يتدرّج إلى',
  noGradient: 'بلا تدرّج',
  gradientDirection: 'نحو',
  gradientDirections: {
    bottom: 'الأسفل',
    right: 'اليمين',
    top: 'الأعلى',
    left: 'اليسار',
  },
  textColour: 'لون النص',
  labelFill: 'خلفية التسمية',
  opacity: 'الشفافية',
  shadow: 'الظل',
  noShadow: 'بدون',
  shadows: { low: 'منخفض', high: 'مرتفع' },
  usedColours: 'في هذا المخطط',
  colourPicker: COLOUR_PICKER_LABELS_AR,
  text: 'النص',
  font: 'الخط',
  fontKeys: {
    sans: 'بلا زوائد',
    serif: 'بزوائد',
    mono: 'ثابت العرض',
    rounded: 'مدوّر',
  },
  fontInDefault: name => `${name} (يُرسم بالخط الافتراضي)`,
  fontSize: 'الحجم',
  fontWeight: 'السماكة',
  italic: 'مائل',
  underline: 'تسطير',
  strikethrough: 'يتوسطه خط',
  textLines: 'الميل والخطوط',
  fontWeights: { 400: 'عادي', 500: 'متوسط', 600: 'شبه عريض', 700: 'عريض' },
  textAlign: 'المحاذاة',
  textAligns: {
    left: 'محاذاة النص لليسار',
    center: 'توسيط النص',
    right: 'محاذاة النص لليمين',
  },
  textVAligns: {
    top: 'النص في الأعلى',
    middle: 'النص في الوسط',
    bottom: 'النص في الأسفل',
  },
  line: 'الخط',
  lineWeight: 'السماكة',
  routing: 'المسار',
  routings: { straight: 'مستقيم', orthogonal: 'بزوايا قائمة', curved: 'منحنٍ' },
  pattern: 'النمط',
  patterns: { solid: 'متّصل', dashed: 'متقطّع', dotted: 'منقّط' },
  lineJumps: 'قفزات الخط',
  jumpStyles: { arc: 'قوس', gap: 'فجوة', none: 'بدون' },
  startHead: 'البداية',
  endHead: 'النهاية',
  lineEnds: 'الطرفان',
  startSide: 'جانب البداية',
  endSide: 'جانب النهاية',
  startPlace: 'موضع البداية، ٪',
  endPlace: 'موضع النهاية، ٪',
  endSides: {
    automatic: 'تلقائي',
    top: 'الأعلى',
    right: 'الأيمن',
    bottom: 'الأسفل',
    left: 'الأيسر',
  },
  placeAutomatic: 'تلقائي',
  bends: 'الانحناءات',
  bendCount: n =>
    n === 0
      ? 'لا انحناءات'
      : `${arabicCount(n, {
          one: 'انحناءة واحدة',
          two: 'انحناءتان',
          few: '# انحناءات',
          many: '# انحناءة',
          other: '# انحناءة',
        })} بوضع يدوي`,
  endMerged: n => `مدموج مع ${arabicCount(n, LINES_AFTER)}`,
  endOnPoint: (n, reason) =>
    `على نقطة واحدة مع ${arabicCount(n, LINES_AFTER)}. غير مدموج${reason ? `: ${reason}` : ''}.`,
  separateEnd: 'فصل',
  giveEndsBack: 'إعادة الطرفين تلقائيين',
  heads: {
    none: 'بلا',
    solid: 'سهم',
    open: 'سهم مفتوح',
    triangle: 'مثلث مفرّغ',
    diamond: 'معيّن مفرّغ',
    diamondFilled: 'معيّن ممتلئ',
    circle: 'دائرة',
    dot: 'نقطة',
    cross: 'علامة ×',
    bar: 'شَرطة',
    lollipop: 'مصّاصة',
    one: 'واحد بالضبط',
    zeroOrOne: 'صفر أو واحد',
    oneOrMany: 'واحد أو أكثر',
    zeroOrMany: 'صفر أو أكثر',
  },
  cornerRadius: 'نصف قطر الزاوية',
  icon: 'الأيقونة',
  noIcon: 'بلا',
  iconPicker: {
    search: 'ابحث عن أيقونة',
    sets: 'مجموعات الأيقونات',
    unnamedSet: n => `المجموعة ${arabicNumber(n)}`,
    count: n => arabicNumber(n),
    custom: 'مخصصة',
    grid: 'الأيقونات',
    none: 'لا توجد أيقونة بهذا الاسم.',
    found: n =>
      arabicCount(n, {
        zero: 'لا توجد أيقونات',
        one: 'أيقونة واحدة',
        two: 'أيقونتان',
        few: '# أيقونات',
        many: '# أيقونة',
        other: '# أيقونة',
      }),
    noIcon: 'بلا أيقونة',
    remove: 'إزالة الأيقونة',
    inDocument: 'في هذا المخطط',
    customName: n => `أيقونة مخصصة ${arabicNumber(n)}`,
    source: 'شيفرة SVG أو اسم أيقونة',
    sourceHint: 'الصق شيفرة SVG أو اكتب اسمًا مثل lucide:home',
    chooseFile: 'اختر ملف SVG',
    preview: 'معاينة',
    keepColours: 'الإبقاء على ألوانها',
    use: 'استخدام الأيقونة',
    refused: reason =>
      reason
        ? `لا يمكن استخدام هذا الملف. السبب: ${reason}.`
        : 'لا يمكن استخدام هذا الملف.',
    tooDetailed: 'هذا الرسم أكثر تفصيلًا من أن يُحفظ في مخطط.',
    readerMissing: 'تعذّر تحميل قارئ SVG.',
    fileTooLarge: 'هذا الملف أكبر من أن يكون أيقونة.',
    fileNotRead: 'تعذّرت قراءة هذا الملف.',
    setMissing: prefix =>
      `مجموعة الأيقونات "${prefix}" غير متاحة في هذا المحرر. لا تُجلب الأيقونات من الإنترنت أبدًا.`,
    nameMissing: name =>
      `لا توجد في هذا المحرر مجموعة فيها أيقونة باسم "${name}".`,
    full: 'هذا المخطط يحفظ أقصى ما يمكنه من الأيقونات.',
    notAdded: 'تعذّرت إضافة هذه الأيقونة.',
  },
  iconNode: 'عقدة أيقونة',
  iconSize: 'حجم الأيقونة',
  iconColour: 'لون الأيقونة',
  iconPlace: 'موضع الأيقونة',
  iconPlaces: {
    above: 'فوق التسمية',
    before: 'قبل التسمية',
    after: 'بعد التسمية',
  },
  frame: 'الإطار',
  collapsed: 'مطويّ',
  group: 'المجموعة',
  groupName: 'الاسم',
  groupOrFrame: 'مجموعة أو إطار',
  groupNote: 'غير مرسومة؛ تتحرك عناصرها وتُحدَّد معًا.',
  frameNote: 'مرسوم بحدّ وتعبئة وعنوان.',
  turnIntoFrame: 'تحويل إلى إطار',
  turnIntoGroup: 'تحويل إلى مجموعة بلا إطار',
  stack: 'ترتيب',
  stackAxes: { none: 'بدون', down: 'عمودي', across: 'أفقي' },
  stackGap: 'المسافة',
  fitToContents: 'ملاءمة المحتوى',
  link: 'الرابط',
  linkUnusable:
    'لا يصلح هذا رابطًا. ابدأه بـ https:// أو mailto: أو بشرطة مائلة / لصفحة داخل هذا التطبيق، ومن غير مسافات.',
  hide: 'إخفاء',
  show: 'إظهار',
  lock: 'قفل',
  lockedWith: name => `مقفل مع ${name} لأنه بداخله.`,
  unlock: 'فتح القفل',
  direction: 'الاتجاه',
  directions: {
    TB: 'إلى الأسفل',
    BT: 'إلى الأعلى',
    LR: 'إلى اليمين',
    RL: 'إلى اليسار',
  },
  background: 'الخلفية',
  gridStyle: 'الشبكة',
  gridStyles: { none: 'بلا', dots: 'نقاط', lines: 'خطوط' },
  gridSize: 'حجم الشبكة',
  elements: 'العناصر',
  hidden: 'مخفي',
  locked: 'مقفل',
  behindLines: 'خلف الخطوط',
  rename: name => `إعادة تسمية ${name}`,
  noElements: 'لم يُرسم شيء بعد. أضف شكلًا من الأدوات.',
  history: 'السجل',
  newestFirst: 'الأحدث أولًا',
  historyRedoable: 'تغييرات تراجعتَ عنها',
  historyRedoableNote: 'الإعادة تُرجعها، والأحدث آخرًا',
  historyNow: 'الآن',
  historyNowNote: 'المخطط كما تراه',
  historyUndoable: 'تغييرات سابقة',
  historyUndoableNote: 'التراجع يعود خطوة بعد خطوة',
  historyStart: 'كما فُتح',
  historyStartNote: 'لا شيء للتراجع عنه بعد',
  historyEarliest: 'قبل أقدم خطوة محفوظة',
  historyHere: 'الآن',
  historyUndone: 'متراجَع عنها',
  historyDropped: n =>
    `حُذف من السجل ${arabicCount(n, { one: 'خطوة قديمة واحدة', two: 'خطوتان قديمتان', few: '# خطوات قديمة', many: '# خطوة قديمة', other: '# خطوة قديمة' })} لإبقائه قصيرًا`,
  historyWent: title => `الآن عند: ${title}`,
  writing: n =>
    n === 0 ? 'جارٍ الكتابة' : `جارٍ الكتابة: ${arabicCount(n, AR_ELEMENTS)}`,
  stopWriting: 'إيقاف',
  showWriting: 'إظهار',
  showWritingLabel: 'إظهار ما يُكتب',
  minimap: 'الخريطة المصغّرة',
  minimapRole: 'خريطة مصغّرة',
  minimapHint:
    'اضغط أو اسحب لنقل العرض إلى هناك. مفاتيح الأسهم تحرّك العرض، ومع Shift بنصف عرض.',
  hideMinimap: 'إخفاء الخريطة المصغّرة',
  showMinimap: 'إظهار الخريطة المصغّرة',
  exportTitle: 'تصدير',
  exportDescription: 'اختر صيغة، ثم نزّل الملف أو انسخ نصه.',
  exportFormat: 'الصيغة',
  formatJson: 'Drawsmith JSON',
  formatMermaid: 'Mermaid',
  mermaidType: 'نوع المخطط',
  mermaidTypes: {
    flowchart: 'مخطط انسيابي',
    sequence: 'مخطط تسلسل',
    class: 'مخطط أصناف',
    er: 'مخطط كيانات',
    state: 'مخطط حالات',
    mindmap: 'خريطة ذهنية',
    architecture: 'مخطط بنية',
    requirement: 'مخطط متطلبات',
    timeline: 'خط زمني',
    c4: 'مخطط C4',
    journey: 'رحلة مستخدم',
    kanban: 'لوحة كانبان',
  },
  mermaidTypeWhole: 'يحفظ كل ما يسعه Mermaid',
  mermaidTypeLeaves: (elements, fields) =>
    `يُسقط ${[
      elements ? arabicCount(elements, AR_ELEMENTS_LEFT) : '',
      fields ? arabicCount(fields, AR_FIELDS_LEFT) : '',
    ]
      .filter(Boolean)
      .join(' و')}`,
  formatDrawio: 'ملف draw.io',
  formatSvg: 'صورة SVG',
  exportScope: 'ما الذي يُصدَّر',
  scopeDiagram: 'المخطط كله',
  scopeSelection: n =>
    `التحديد، ${arabicCount(n, { one: 'عنصر واحد', two: 'عنصران', few: '# عناصر', many: '# عنصرًا', other: '# عنصر' })}`,
  fileName: 'اسم الملف',
  exportText: 'ما سيُحفظ',
  exportFile: 'هذه الصيغة ملف بلا نص يُعرض. نزّله لتفتحه.',
  exportBusy: 'يُجهَّز الملف…',
  exportFailed: reason => `تعذّر تجهيزه: ${reason}`,
  exportRefused: 'هذا التطبيق لا يسمح بإخراجه.',
  exportWarnings: 'ما لا تحفظه هذه الصيغة',
  exportWarningCodes: EXPORT_NOTES_AR,
  exportNotes: 'ملاحظات',
  exportLostShape: t =>
    t.groups
      ? `تُرسم ${arabicCount(t.count, AR_NODES)} أشكالًا بسيطة: ${t.groups.map(g => `${listAr(g.shapes)} على هيئة ${g.standIn}`).join('، ')}.`
      : `تُرسم ${arabicCount(t.count, AR_NODES)} من ${arabicCount(t.shapes, { one: 'شكل واحد', two: 'شكلين', few: '# أشكال', many: '# شكلًا', other: '# شكل' })} أشكالًا بسيطة.`,
  exportLostSettings: n => `لا تُحفظ إعدادات ${arabicCount(n, AR_NODES_OF)}.`,
  exportLostPorts: n =>
    `تفقد الخطوط عند ${arabicCount(n, AR_NODES_OF)} نقاط وصلها، فتنتهي عند أقرب جانب.`,
  exportLostName: n =>
    `لا تستطيع هذه الصيغة تسمية أشكال ${arabicCount(n, AR_NODES_OF)}، فتُقرأ عند العودة أشكالًا بسيطة.`,
  exportNothing: 'لا شيء للتصدير.',
  download: 'تنزيل',
  copyText: 'نسخ النص',
  copied: 'نُسخ.',
  copyFailed: 'تعذّر النسخ. حدّد النص وانسخه بنفسك.',
  exportScopeNote:
    'الإطار المحدَّد يأتي بما بداخله، والخط يأتي حين يُحدَّد طرفاه كلاهما.',
  exportBackground: 'الخلفية',
  backgroundKept: 'تبقى',
  backgroundClear: 'شفافة',
  exportColors: 'الألوان',
  colorsCanvas: 'كما على اللوحة',
  colorsLight: 'فاتحة',
  colorsDark: 'داكنة',
  exportScale: 'الحجم',
  scaleLabel: n => `${arabicNumber(n)}×`,
  exportMarks: 'الحالات الحيّة',
  marksDrawn: 'تُرسم',
  marksLeftOut: 'لا تُرسم',
  exportPreview: 'معاينة الصورة',
  exportPixels: (w, h) => `${arabicNumber(w)} × ${arabicNumber(h)} بكسل`,
  exportUnits: (w, h) => `${arabicNumber(w)} × ${arabicNumber(h)} وحدة`,
  exportTooLarge: t =>
    `بحجم ${arabicNumber(t.scale)}× تكون الصورة ${arabicNumber(t.width)} × ${arabicNumber(t.height)} بكسل، أكثر مما تقبله هذه الصيغة (${t.side !== undefined ? `${arabicNumber(t.side)} بكسل للضلع` : `${arabicNumber(t.limit)} بكسل`}). ${t.fits !== null ? `تتسع بحجم ${arabicNumber(t.fits)}×.` : 'لا تتسع بأي حجم: صدّر جزءًا محدَّدًا، أو SVG.'}`,
  close: 'إغلاق',
  shortcuts: 'اختصارات لوحة المفاتيح',
  shortcutsDescription:
    'ما يفعله كل مفتاح في هذا المحرر. المفتاح الذي لا يفعل شيئًا حيث التحديد الآن يظهر باهتًا.',
  shortcutsFilter: 'تصفية الاختصارات',
  shortcutsFilterPlaceholder: 'صفِّ بالاسم أو بالمفتاح',
  shortcutsNone: typed => `لا يطابق أي اختصار «${typed}».`,
  shortcutsFound: n =>
    arabicCount(n, {
      one: 'اختصار واحد',
      two: 'اختصاران',
      few: '# اختصارات',
      many: '# اختصارًا',
      other: '# اختصار',
    }),
  shortcutsNotHere: 'لا يفعل شيئًا هنا الآن',
  shortcutsOr: 'أو',
  shortcutGroups: {
    general: 'عام',
    edit: 'التحرير',
    select: 'التحديد',
    arrange: 'النقل والحجم',
    lines: 'الخطوط',
    tools: 'الأدوات',
    view: 'العرض',
    rows: 'صفوف الجدول',
  },
  shortcutsOfKind: kind => `مفاتيح ${kind}`,
  keyNames: {
    Control: 'كنترول',
    Command: 'كوماند',
    Option: 'أوبشن',
    Alt: 'ألت',
    Shift: 'شيفت',
    Meta: 'ميتا',
    ArrowLeft: 'سهم اليسار',
    ArrowRight: 'سهم اليمين',
    ArrowUp: 'سهم الأعلى',
    ArrowDown: 'سهم الأسفل',
    Enter: 'إدخال',
    Escape: 'هروب',
    Delete: 'حذف',
    Backspace: 'مسح للخلف',
    Tab: 'جدولة',
    Space: 'مسافة',
    ContextMenu: 'مفتاح القائمة',
    '[': 'قوس مربع أيسر',
    ']': 'قوس مربع أيمن',
    '.': 'نقطة',
    ',': 'فاصلة',
    '?': 'علامة استفهام',
    '/': 'شرطة مائلة',
  },
  keyActions: {
    commandPalette: 'فتح لوحة الأوامر',
    find: 'البحث في العناصر',
    shortcuts: 'عرض اختصارات لوحة المفاتيح',
    contextMenu: 'فتح القائمة',
    fit: 'ملاءمة العرض',
    nextRegion: 'الانتقال إلى الجزء التالي من المحرر',
    previousRegion: 'الانتقال إلى الجزء السابق من المحرر',
    focusFloating: 'الانتقال إلى الشريط بجانب التحديد',
  },
  import: 'استيراد',
  importTitle: 'استيراد مخطط',
  importDescription:
    'الصق Mermaid أو PlantUML أو Drawsmith JSON أو مخطط draw.io، أو أفلت ملفًا هنا، أو اختر ملفًا.',
  importText: 'Mermaid أو PlantUML أو JSON أو draw.io',
  importFile: 'اختر ملفًا',
  importDrop: 'أفلت الملف لقراءته',
  importFound: f =>
    `${f.format === 'json' ? 'Drawsmith JSON' : f.format === 'drawio' ? 'draw.io' : f.format === 'plantuml' ? 'PlantUML' : f.format === 'kind' ? 'نصه الخاص' : 'Mermaid'}: ${f.kind} فيه ${arabicCount(f.nodes, AR_NODES)} و${arabicCount(f.edges, AR_EDGES)}.`,
  diagramKind: kind =>
    ({
      flowchart: 'مخطط انسيابي',
      sequence: 'مخطط تسلسل',
      architecture: 'مخطط بنية',
      class: 'مخطط أصناف',
      er: 'مخطط كيانات',
      state: 'مخطط حالات',
      mindmap: 'خريطة ذهنية',
      orgchart: 'هيكل تنظيمي',
      network: 'مخطط شبكة',
      activity: 'مخطط أنشطة',
      component: 'مخطط مكوّنات',
      deployment: 'مخطط نشر',
      usecase: 'مخطط حالات استخدام',
      wbs: 'هيكل تجزئة العمل',
      free: 'مخطط',
    })[kind] ?? 'مخطط',
  importUnsupported: keyword =>
    `هذا مخطط Mermaid من نوع ${keyword}، ولا يمكن رسمه بعد.`,
  importUnsupportedPlantUML: type =>
    `هذا مخطط PlantUML من نوع ${type}، ولا يمكن رسمه بعد.`,
  importOtherXml: root =>
    `هذا الـ XML ليس مخطط draw.io: أول عنصر فيه <${root}>.`,
  importInvalid: 'يبدأ هذا كـ JSON لكنه ليس JSON.',
  importTooLarge: 'النص أطول من أن يُستورد.',
  importNothing: 'لا يوجد مخطط في هذا النص.',
  importWarnings: 'ما غيّره الاستيراد أو تركه',
  importRepeated: r => {
    const names = r.subjects.map(s =>
      'name' in s
        ? s.name
        : 'cell' in s
          ? `الخلية ${s.cell}`
          : arabicNumber(s.line)
    );
    if (r.more > 0) names.push(`${arabicNumber(r.more)} غيرها`);
    const head = arabicCount(
      r.count,
      r.of === 'text'
        ? AR_TIMES
        : r.of === 'shape'
          ? AR_SHAPES
          : r.of === 'line'
            ? AR_EDGES
            : AR_ELEMENTS
    );
    const lines = r.subjects.length + r.more;
    const what =
      r.of === 'text'
        ? `${lines === 1 ? 'السطر' : lines === 2 ? 'السطران' : 'الأسطر'} ${listAr(names)}`
        : listAr(names);
    return `${head}: ${r.kind}: ${what}`;
  },
  importWarningCodes: IMPORT_NOTES_AR,
  importFontsMissing: families =>
    families.length === 1
      ? `يستعمل هذا الملف الخط ${families[0]}، ولم تحمّله هذه الصفحة.`
      : families.length === 2
        ? `يستعمل هذا الملف الخطين ${listAr(families)}، ولم تحمّلهما هذه الصفحة.`
        : `يستعمل هذا الملف الخطوط ${listAr(families)}، ولم تحمّلها هذه الصفحة.`,
  importWarningAbout: (subject, text) =>
    `${'name' in subject ? quoted(subject.name) : 'cell' in subject ? `الخلية ${subject.cell}` : `السطر ${arabicNumber(subject.line)}`}: ${text}.`,
  importReplace: 'استبدال المخطط',
  importBeside: 'إضافة بجانبه',
  importBusy: 'يُضاف المخطط…',
  importFailed: reason => `تعذّرت الإضافة: ${reason}`,
  importRefused: 'هذا التطبيق لا يقبله.',
  templates: 'جديد من قالب',
  templatesTitle: 'ابدأ من قالب',
  templatesDescription:
    'في كل قالب عناصر قليلة بكلمات تستبدلها. استخدمه ثم اجعله لك.',
  templatesList: 'القوالب',
  templateUse: 'استخدام هذا القالب',
  templateReplace: 'استبدال المخطط',
  templateBeside: 'إضافة بجانبه',
  templateBusy: 'يُضاف القالب…',
  templateFailed: reason => `تعذّرت الإضافة: ${reason}`,
  templateStartedStep: name => `البدء من ${name}`,
  templateAddedStep: name => `إضافة ${name}`,
  searchShapesAndTemplates: 'ابحث عن شكل أو قالب',
  templatesFound: n =>
    n === 0
      ? 'لا قوالب'
      : arabicCount(n, {
          one: 'قالب واحد',
          two: 'قالبان',
          few: '# قوالب',
          many: '# قالبًا',
          other: '# قالب',
        }),
  allTemplates: 'كل القوالب…',
  emptyTitle: 'لم يُرسم شيء بعد',
  emptyHint:
    'ابدأ من قالب، أو ارسم: أضف شكلًا من الشريط، أو انقر نقرًا مزدوجًا على اللوحة.',
  find: 'البحث في العناصر',
  findPlaceholder: 'بحث',
  found: n =>
    n === 0
      ? 'لم يُعثر على أي عنصر'
      : `عُثر على ${arabicCount(n, {
          one: 'عنصر واحد',
          two: 'عنصران',
          few: '# عناصر',
          many: '# عنصرًا',
          other: '# عنصر',
        })}`,
  foundAt: (at, n) => `${arabicNumber(at)} من ${arabicNumber(n)}`,
  foundNothing: query => `لا يحتوي أي عنصر على «${query}».`,
  selectionBar: 'إجراءات التحديد',
  moreActions: 'إجراءات أخرى',
  textBar: 'تنسيق النص',
  bold: 'عريض',
  removeLink: 'إزالة الرابط',
  align: 'محاذاة',
  elementCard: name => `عن ${name}`,
  nothingToArrange:
    'التخطيط أو الأعمدة المرتّبة تضع كل شيء هنا في مكانه، فلا شيء يُرتَّب.',
  lanesKept: 'المسارات موضوعة يدويًا، فيتركها الترتيب والتخطيط التلقائي كما هي.',
  pages: 'الصفحات',
  pageName: n => `الصفحة ${arabicNumber(n)}`,
  pageTab: (at, count) => `${arabicNumber(at)} من ${arabicNumber(count)}`,
  pageKeys:
    'يعرض Enter الصفحة. ويعيد F2 تسميتها، ويحذفها Delete، وينقلها Alt مع Shift وسهم.',
  addPage: 'إضافة صفحة',
  pageActions: name => `إجراءات ${name}`,
  renamePage: 'إعادة التسمية',
  duplicatePage: 'تكرار',
  movePageEarlier: 'نقل إلى الأمام',
  movePageLater: 'نقل إلى الخلف',
  deletePage: 'حذف الصفحة',
  pageNameField: name => `اسم ${name}`,
  lastPage: 'يبقى في الملف صفحة واحدة على الأقل.',
  pageShown: (name, at, count) =>
    `${name}، الصفحة ${arabicNumber(at)} من ${arabicNumber(count)}`,
  pageAdded: name => `أُضيفت ${name}.`,
  pageRenamed: name => `صار اسمها ${name}.`,
  pageMoved: (name, at, count) =>
    `نُقلت ${name} إلى الموضع ${arabicNumber(at)} من ${arabicNumber(count)}.`,
  pageDeleted: name => `حُذفت ${name}.`,
  pageRestored: name => `أُعيدت ${name}.`,
  undoDelete: 'تراجع',
  importPagesFound: n =>
    `ملف فيه ${arabicCount(n, {
      one: 'صفحة واحدة',
      two: 'صفحتان',
      few: '# صفحات',
      many: '# صفحة',
      other: '# صفحة',
    })}.`,
  importOpenPages: 'فتح صفحاته',
  importAddPages: 'إضافة صفحاته',
  importReplacePage: 'استبدال هذه الصفحة',
  importNewPage: 'إضافته صفحةً جديدة',
  exportPages: 'الصفحات',
  exportThisPage: 'هذه الصفحة',
  exportEveryPage: n => `كل الصفحات (${arabicNumber(n)})`,
  linkToPage: 'رابط إلى صفحة',
  linkNoPage: 'بلا صفحة',
  goToPage: name => `الانتقال إلى ${name}`,
};
