/* Every word the gallery says, in English and Arabic. */

export type Lang = 'en' | 'ar';

const EN = {
  title: 'Lineweight',
  themes: 'Galley · Lampblack',
  theme: 'Theme',
  galley: 'Galley',
  lampblack: 'Lampblack',
  language: 'Language',
  lead: "Drawsmith's interface drawn the way a careful drafter draws: ink on a near-white ground, every line's weight saying what it is, and one vermilion for what the hand does. These are the parts the editor, the docs and the examples are built from.",
  facts: {
    system: 'System',
    light: 'Light mode',
    dark: 'Dark mode',
    type: 'Type',
    builtFrom: 'Built from',
    builtFromValue: 'shadcn parts on Radix, restyled',
  },
  colour: {
    title: 'Colour',
    intro:
      'Ink on a near-white ground. The hand’s vermilion is for selection, focus, hover and the pressed tool, and nothing is vermilion at rest. Errors stay ink, with a diamond and words.',
    token: 'Token',
    job: 'Job',
    groups: {
      ground: 'Ground',
      ruleInk: 'Rule and ink',
      generated: 'Generated',
      hand: 'Hand',
    },
    jobs: {
      ground: 'The page and the canvas.',
      'ground-raised': 'Panels, inputs and the diagram’s surface.',
      'ground-sunk': 'Toolbars, rails and code.',
      'ground-float': 'Menus, palettes and dialogs.',
      rule: 'Hairlines between panels and rows.',
      'rule-strong': 'Control borders.',
      ink: 'Text and what a person drew.',
      'ink-soft': 'Secondary text.',
      generated: 'Lines the engine drew that nobody has touched.',
      'generated-ink': 'Generated entries in the history.',
      'generated-fill': 'Fills of generated marks.',
      hand: 'Selection, focus, hover, the pressed tool.',
      'hand-ink': 'Text for what a person changed.',
      'hand-wash': 'Behind the highlighted row.',
    },
    pigments: 'Pigments for diagrams',
    pigmentsIntro:
      'Eight named pigments, one for each of the engine’s palette keys, all quieter than the hand.',
  },
  weight: {
    title: 'Line weights',
    intro:
      'A line’s weight says what it is, in the chrome and on the canvas alike.',
    hair: 'Structure read past: rules, frames, input borders.',
    line: 'Everything drawn: outlines, edges, icons, the primary button.',
    hand: 'What a person is doing: selection, the focus ring, a field to fix.',
  },
  radius: {
    title: 'Roundness',
    intro: 'One scale of four steps for nodes and interface alike.',
    none: 'Docked panels, tables, title blocks.',
    soft: 'Buttons, inputs, menus, tooltips, floating panels.',
    round: 'The rounded rectangle node. Nothing in the interface.',
    pill: 'Slider tracks.',
  },
  space: {
    title: 'Space',
    intro: 'A 4 px base. Panels are dense; pages breathe.',
  },
  type: {
    title: 'Type',
    intro:
      'Fustat for the interface and prose; Cascadia Mono for code, keys and measures.',
    sample: 'Paste Mermaid text and the engine lays it out.',
    code: 'renderDiagram(source, { theme })',
  },
  icons: {
    title: 'Icons',
    intro:
      'Drawn for the system on a 20 unit grid with the line weight, flat ends and mitred corners. Undo, redo, the chevron and the panel turn round in a right-to-left page.',
  },
  states: {
    title: 'Every control in every state',
    intro:
      'Hover, focus and press are drawn here by attribute so they can be seen side by side; the controls answer the pointer and keys the same way.',
    part: 'Part',
    rest: 'Rest',
    hover: 'Hover',
    focus: 'Focus',
    pressed: 'Pressed or on',
    disabled: 'Disabled',
    toFix: 'to fix',
  },
  parts: {
    primary: 'Button, primary',
    plain: 'Button, plain',
    ghost: 'Button, ghost',
    iconButton: 'Icon button',
    toggle: 'Toggle',
    toggleGroup: 'Toggle group',
    tabs: 'Tabs',
    input: 'Input',
    select: 'Select',
    radio: 'Radio',
    slider: 'Slider',
    swatches: 'Swatch picker',
    link: 'Breadcrumb link',
    kbd: 'Key',
  },
  open: {
    title: 'Open',
    intro:
      'What opens: a toolbar with its tooltip, a menu with a submenu, a popover and the command list, drawn open. The rest open from their triggers.',
  },
  picker: {
    title: 'Colour picker',
    intro:
      'Any colour beside the pigments: brightness and saturation across the area, the hue under it, and the hex typed or pasted. A drag or a run of arrow keys is reported as one change, so it is one undo step.',
    live: 'Live',
    changes: (n: number) => (n === 1 ? '1 change' : `${n} changes`),
    grey: 'A grey keeps its hue',
    disabled: 'Disabled',
  },
  try: {
    title: 'Try them',
    intro:
      'Open each by pointer or by keyboard: Enter or Space on a trigger, Shift+F10 on the drawing, ⌘K or Ctrl+K for the palette, Escape to close.',
  },
  accept: 'Accept diagram',
  revert: 'Revert to generated',
  export: 'Export',
  undo: 'Undo',
  redo: 'Redo',
  snap: 'Snap to grid',
  alignLeft: 'Align left',
  alignCentre: 'Align centres',
  alignRight: 'Align right',
  mermaid: 'Mermaid',
  commands: 'Commands',
  label: 'Label',
  labelValue: 'Release stock',
  shape: 'Shape',
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
  engine: 'Engine',
  interface: 'Interface',
  themeTab: 'Theme',
  direction: 'Direction',
  directions: {
    TB: 'Top to bottom',
    LR: 'Left to right',
    BT: 'Bottom to top',
    RL: 'Right to left',
  },
  colourName: 'Colour',
  stroke: 'Line weight',
  strokeValue: (v: number) => `${v.toFixed(1)} px`,
  breadcrumbStart: 'Start',
  breadcrumbPage: 'Draw your first diagram',
  zoom: 'Zoom',
  select: 'Select',
  pan: 'Pan',
  connector: 'Connector',
  frame: 'Group frame',
  text: 'Text',
  editor: 'Editor',
  menu: {
    open: 'Node',
    cut: 'Cut',
    copy: 'Copy',
    duplicate: 'Duplicate',
    paste: 'Paste',
    connect: 'Connect to…',
    colour: 'Colour',
    front: 'Bring to front',
    lock: 'Locked',
    delete: 'Delete',
  },
  popover: {
    trigger: 'Corner',
    title: 'Corner radius',
    description: 'Soft for rectangles, round for the rounded rectangle.',
  },
  command: {
    placeholder: 'Type a command',
    query: 'align',
    arrange: 'Arrange · 2 selected',
    layout: 'Layout',
    alignLeft: 'Align left edges',
    alignCentre: 'Align centres vertically',
    alignRight: 'Align right edges',
    relayout: 'Re-run layout, keep my edits',
    empty: 'No command by that name.',
    title: 'Commands',
    description: 'Search for a command to run.',
  },
  note: {
    title: 'Fonts are measured, not guessed',
    body: 'The engine sizes every box with its own tables, so a diagram reads the same on a server and in the browser.',
  },
  query: {
    title: 'Line 7 can’t be drawn',
    body: 'B --> C points at nothing named C. Name a node C, or point the arrow at one that exists.',
  },
  link: 'Link',
  linkValue: 'runbooks/stock',
  linkError:
    'This link has no scheme. Start it with https:// or with / for a page in this app.',
  table: {
    caption: 'Props of Diagram',
    prop: 'Prop',
    type: 'Type',
    does: 'What it does',
    rows: [
      ['source', 'string', 'Mermaid text, or a document as JSON.'],
      ['theme', 'Theme', 'Sizes, weights and colours, from createTheme.'],
      ['colors', "'page' | 'light' | 'dark'", 'Where the colours come from.'],
    ] as readonly (readonly [string, string, string])[],
  },
  elements: {
    title: 'Elements',
    storefront: 'Storefront',
    cart: 'Cart',
    checkout: 'Checkout',
    recovery: 'Recovery',
    release: 'Release stock',
    email: 'Email buyer',
    toggle: 'Show or hide',
  },
  history: {
    title: 'History',
    items: [
      'Link set on Release stock',
      'Madder on Release stock',
      'Cancel order renamed Release stock',
      'Connected Paid? to Release stock',
      'Recovery group, 2 steps',
      'Fulfilment group, 2 steps',
      'Storefront group, 2 steps',
      'Diagram generated from Mermaid',
    ],
  },
  contextTarget: 'Right-click here, or focus it and press Shift+F10',
  dialog: {
    trigger: 'Rename diagram',
    title: 'Rename diagram',
    description: 'The name is shown in the toolbar and used for exports.',
    name: 'Name',
    value: 'checkout-flow.mmd',
    cancel: 'Cancel',
    save: 'Rename',
    close: 'Close',
  },
  palette: 'Command palette',
  diagram: {
    title: 'Drawn by the engine',
    intro:
      'A diagram drawn by <Diagram> with the Lineweight theme: its colours come from the same stylesheet, its line weights and corners from the theme.',
    source: `flowchart LR
  cart[Cart] --> checkout[Checkout] --> paid{Paid?}
  paid -->|yes| pick[Pick and pack] --> ship[Ship]
  paid -->|no| release(Release stock) --> email[Email buyer]
  subgraph fulfil [Fulfilment]
    pick
    ship
  end`,
  },
};

const AR: typeof EN = {
  ...EN,
  title: 'Lineweight',
  themes: 'Galley · Lampblack',
  theme: 'السمة',
  galley: 'Galley',
  lampblack: 'Lampblack',
  language: 'اللغة',
  lead: 'واجهة Drawsmith مرسومة كما يرسم مهندس متأنٍّ: حبر على أرضية شبه بيضاء، ولكل خط وزن يقول ما هو، ولون قرمزي واحد لما تفعله اليد. هذه هي القطع التي يُبنى منها المحرّر والتوثيق والأمثلة.',
  facts: {
    system: 'النظام',
    light: 'الوضع الفاتح',
    dark: 'الوضع الداكن',
    type: 'الخطوط',
    builtFrom: 'يُبنى من',
    builtFromValue: 'مكوّنات shadcn على Radix بمظهر جديد',
  },
  colour: {
    ...EN.colour,
    title: 'اللون',
    intro:
      'حبر على أرضية شبه بيضاء. والقرمزي لليد: للتحديد والتركيز والتمرير والأداة المضغوطة، ولا شيء قرمزي وهو ساكن. والأخطاء تبقى بالحبر، مع معيّن وكلمات.',
    token: 'الرمز',
    job: 'الوظيفة',
    groups: {
      ground: 'الأرضية',
      ruleInk: 'الخط والحبر',
      generated: 'المولَّد',
      hand: 'اليد',
    },
    jobs: {
      ground: 'الصفحة واللوحة.',
      'ground-raised': 'اللوحات والحقول وسطح المخطط.',
      'ground-sunk': 'أشرطة الأدوات والحواشي والشيفرة.',
      'ground-float': 'القوائم ولوحة الأوامر والنوافذ.',
      rule: 'الخطوط الشعرية بين اللوحات والصفوف.',
      'rule-strong': 'حدود عناصر التحكم.',
      ink: 'النص وما رسمه شخص.',
      'ink-soft': 'النص الثانوي.',
      generated: 'خطوط رسمها المحرّك ولم يلمسها أحد.',
      'generated-ink': 'المدخلات المولّدة في السجل.',
      'generated-fill': 'تعبئة العلامات المولّدة.',
      hand: 'التحديد والتركيز والتمرير والأداة المضغوطة.',
      'hand-ink': 'نص ما غيّره شخص.',
      'hand-wash': 'خلف الصف المضيء.',
    },
    pigments: 'أصباغ للمخططات',
    pigmentsIntro:
      'ثمانية أصباغ بأسماء، لكل مفتاح من مفاتيح لوحة المحرّك صبغ، وكلها أهدأ من لون اليد.',
  },
  weight: {
    title: 'أوزان الخطوط',
    intro: 'وزن الخط يقول ما هو، في الواجهة وعلى اللوحة.',
    hair: 'بنية تُقرأ عابرًا: الفواصل والأطر وحدود الحقول.',
    line: 'كل ما يُرسم: الحدود والوصلات والأيقونات والزر الأساسي.',
    hand: 'ما يفعله شخص: التحديد وحلقة التركيز وحقل يحتاج إصلاحًا.',
  },
  radius: {
    title: 'الاستدارة',
    intro: 'سلّم واحد من أربع درجات للعقد والواجهة على السواء.',
    none: 'اللوحات المثبّتة والجداول وكتل البيانات.',
    soft: 'الأزرار والحقول والقوائم والتلميحات واللوحات العائمة.',
    round: 'عقدة المستطيل المدوّر. ولا شيء في الواجهة.',
    pill: 'مسارات المنزلقات.',
  },
  space: {
    title: 'المسافات',
    intro: 'على أساس ٤ بكسل. اللوحات كثيفة، والصفحات تتنفّس.',
  },
  type: {
    title: 'الخطوط',
    intro: 'Fustat للواجهة والنص، وCascadia Mono للشيفرة والمفاتيح والقياسات.',
    sample: 'الصق نص Mermaid فيرتّبه المحرّك.',
    code: 'renderDiagram(source, { theme })',
  },
  icons: {
    title: 'الأيقونات',
    intro:
      'رُسمت للنظام على شبكة من ٢٠ وحدة بوزن الخط، بأطراف مسطّحة وزوايا حادّة. التراجع والإعادة والسهم واللوحة تنقلب في الصفحة من اليمين إلى اليسار.',
  },
  states: {
    title: 'كل عنصر تحكم في كل حالة',
    intro:
      'التمرير والتركيز والضغط مرسومة هنا بسمات حتى تُرى جنبًا إلى جنب؛ والعناصر تستجيب للمؤشر والمفاتيح بالطريقة نفسها.',
    part: 'القطعة',
    rest: 'ساكن',
    hover: 'تمرير',
    focus: 'تركيز',
    pressed: 'مضغوط أو مفعّل',
    disabled: 'معطّل',
    toFix: 'يحتاج إصلاحًا',
  },
  parts: {
    primary: 'زر أساسي',
    plain: 'زر بإطار',
    ghost: 'زر شفاف',
    iconButton: 'زر أيقونة',
    toggle: 'مفتاح تبديل',
    toggleGroup: 'مجموعة تبديل',
    tabs: 'تبويبات',
    input: 'حقل',
    select: 'قائمة اختيار',
    radio: 'زر اختيار',
    slider: 'منزلق',
    swatches: 'منتقي الأصباغ',
    link: 'رابط مسار التنقل',
    kbd: 'مفتاح',
  },
  open: {
    title: 'مفتوحة',
    intro:
      'ما يُفتح: شريط أدوات مع تلميحه، وقائمة بقائمة فرعية، ولوحة منبثقة، وقائمة الأوامر، مرسومة مفتوحة. والباقي يُفتح من مشغّله.',
  },
  picker: {
    title: 'منتقي الألوان',
    intro:
      'أي لون إلى جانب الأصباغ: السطوع والتشبّع في المساحة، والصبغة تحتها، والرمز الست عشري كتابةً أو لصقًا. السحب أو تتابع مفاتيح الأسهم يُبلَّغ تغييرًا واحدًا، فهو خطوة تراجع واحدة.',
    live: 'تجربة',
    changes: (n: number) =>
      n === 1
        ? 'تغيير واحد'
        : n === 2
          ? 'تغييران'
          : `${n.toLocaleString('ar')} تغييرات`,
    grey: 'الرمادي يحفظ صبغته',
    disabled: 'معطّل',
  },
  try: {
    title: 'جرّبها',
    intro:
      'افتح كلًّا منها بالمؤشر أو بلوحة المفاتيح: Enter أو Space على المشغّل، وShift+F10 على الرسم، و⌘K أو Ctrl+K للوحة الأوامر، وEscape للإغلاق.',
  },
  accept: 'اعتماد المخطط',
  revert: 'العودة إلى المولَّد',
  export: 'تصدير',
  undo: 'تراجع',
  redo: 'إعادة',
  snap: 'الالتقاط بالشبكة',
  alignLeft: 'محاذاة لليسار',
  alignCentre: 'محاذاة المراكز',
  alignRight: 'محاذاة لليمين',
  commands: 'الأوامر',
  label: 'التسمية',
  labelValue: 'إلغاء الحجز',
  shape: 'الشكل',
  left: 'يسار',
  centre: 'وسط',
  right: 'يمين',
  engine: 'المحرّك',
  interface: 'الواجهة',
  themeTab: 'السمة',
  direction: 'الاتجاه',
  directions: {
    TB: 'من الأعلى للأسفل',
    LR: 'من اليسار لليمين',
    BT: 'من الأسفل للأعلى',
    RL: 'من اليمين لليسار',
  },
  colourName: 'اللون',
  stroke: 'وزن الخط',
  strokeValue: (v: number) =>
    `${v.toLocaleString('ar-EG', { minimumFractionDigits: 1 })} بكسل`,
  breadcrumbStart: 'البداية',
  breadcrumbPage: 'ارسم مخططك الأول',
  zoom: 'التكبير',
  select: 'تحديد',
  pan: 'تحريك',
  connector: 'وصلة',
  frame: 'إطار مجموعة',
  text: 'نص',
  editor: 'المحرّر',
  menu: {
    open: 'عقدة',
    cut: 'قص',
    copy: 'نسخ',
    duplicate: 'تكرار',
    paste: 'لصق',
    connect: 'صِل بـ…',
    colour: 'اللون',
    front: 'إلى الأمام',
    lock: 'مقفلة',
    delete: 'حذف',
  },
  popover: {
    trigger: 'الزاوية',
    title: 'نصف قطر الزاوية',
    description: 'لينة للمستطيلات، ومدوّرة للمستطيل المدوّر.',
  },
  command: {
    placeholder: 'اكتب أمرًا',
    query: 'محاذاة',
    arrange: 'الترتيب · عنصران محددان',
    layout: 'التخطيط',
    alignLeft: 'محاذاة الحواف اليسرى',
    alignCentre: 'محاذاة المراكز عموديًا',
    alignRight: 'محاذاة الحواف اليمنى',
    relayout: 'أعد الترتيب مع إبقاء تعديلاتي',
    empty: 'لا أمر بهذا الاسم.',
    title: 'الأوامر',
    description: 'ابحث عن أمر لتشغيله.',
  },
  note: {
    title: 'الخطوط تُقاس ولا تُخمَّن',
    body: 'يقيس المحرّك كل صندوق بجداوله، فيُقرأ المخطط نفسه على الخادم وفي المتصفح.',
  },
  query: {
    title: 'تعذّر رسم السطر ٧',
    body: 'B --> C يشير إلى ما لا اسم له C. سمِّ عقدة C، أو وجّه السهم إلى عقدة موجودة.',
  },
  link: 'الرابط',
  linkError:
    'الرابط بلا بروتوكول. ابدأه بـ https:// أو بشرطة مائلة / لصفحة داخل هذا التطبيق.',
  table: {
    caption: 'خصائص Diagram',
    prop: 'الخاصية',
    type: 'النوع',
    does: 'ما تفعله',
    rows: [
      ['source', 'string', 'نص Mermaid، أو مستند JSON.'],
      ['theme', 'Theme', 'المقاسات والأوزان والألوان، من createTheme.'],
      ['colors', "'page' | 'light' | 'dark'", 'من أين تأتي الألوان.'],
    ],
  },
  elements: {
    title: 'العناصر',
    storefront: 'واجهة المتجر',
    cart: 'السلة',
    checkout: 'الدفع',
    recovery: 'الاسترداد',
    release: 'إلغاء الحجز',
    email: 'إبلاغ العميل',
    toggle: 'إظهار أو إخفاء',
  },
  history: {
    title: 'السجل',
    items: [
      'رابط على إلغاء الحجز',
      'فُوّة على إلغاء الحجز',
      'إلغاء الطلب صار إلغاء الحجز',
      'وصلت تم الدفع؟ بإلغاء الحجز',
      'مجموعة الاسترداد، خطوتان',
      'مجموعة التجهيز، خطوتان',
      'مجموعة واجهة المتجر، خطوتان',
      'مخطط مولَّد من Mermaid',
    ],
  },
  contextTarget: 'انقر بالزر الأيمن هنا، أو ركّز عليه واضغط Shift+F10',
  dialog: {
    trigger: 'إعادة تسمية المخطط',
    title: 'إعادة تسمية المخطط',
    description: 'يظهر الاسم في شريط الأدوات ويُستعمل عند التصدير.',
    name: 'الاسم',
    value: 'checkout-flow.mmd',
    cancel: 'إلغاء',
    save: 'إعادة التسمية',
    close: 'إغلاق',
  },
  palette: 'لوحة الأوامر',
  diagram: {
    title: 'رسمه المحرّك',
    intro:
      'مخطط رسمه <Diagram> بسمة Lineweight: ألوانه من ورقة الأنماط نفسها، وأوزان خطوطه وزواياه من السمة.',
    source: `flowchart RL
  cart[السلة] --> checkout[الدفع] --> paid{تم الدفع؟}
  paid -->|نعم| pick[التجهيز والتغليف] --> ship[الشحن]
  paid -->|لا| release(إلغاء الحجز) --> email[إبلاغ العميل]
  subgraph fulfil [التجهيز]
    pick
    ship
  end`,
  },
};

/** The words for a language. */
export function copyFor(lang: Lang): typeof EN {
  return lang === 'ar' ? AR : EN;
}

export type Copy = typeof EN;
