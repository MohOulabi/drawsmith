import type { RoadmapArea } from '../lib/roadmap';
import type { BringFormat } from './sources';

// Every word the page says, in English and in Arabic. The Arabic is
// written for an Arabic reader, not word for word: names of packages,
// functions and file formats stay in Latin letters, as a developer
// writes them.

/** The page's two languages. */
export type Lang = 'en' | 'ar';

/** One diagram kind's name and what it is for. */
export interface KindWords {
  name: string;
  about: string;
}

/** Every word on the page in one language. */
/** A short fact: a few words, and a sentence about them. */
export interface Point {
  name: string;
  about: string;
}

export interface Copy {
  title: string;
  /** That this is a beta: the banner and the title block say it alike. */
  beta: string;
  /** The beta note under the bar. */
  betaNote: { label: string; lead: string; rest: string; stable: string };
  coming: {
    title: string;
    body: string;
    roadmap: string;
    /** The parts of Drawsmith the plans are grouped by. */
    areas: Record<RoadmapArea, string>;
    /** Each planned item's title, by its id on the roadmap; the English
     *  page takes the roadmap's own. */
    items: Record<string, string>;
  };
  flow: {
    title: string;
    body: string;
    run: string;
    running: string;
    again: string;
    try: string;
    ended: string;
    see: string;
    canvas: string;
    stepTypes: {
      trigger: string;
      condition: string;
      action: string;
      end: string;
    };
    states: { running: string; done: string; skipped: string };
    yes: string;
    no: string;
    steps: {
      order: string;
      stock: string;
      charge: string;
      backorder: string;
      ship: string;
    };
    reasons: {
      triggerInput: string;
      endOutput: string;
      outputToInput: string;
      outputUsed: string;
      itself: string;
    };
  };
  editorPage: {
    title: string;
    back: string;
    demo: string;
    textTitle: string;
    file: string;
    png: string;
  };
  links: { licence: string; compatibility: string; changes: string };
  formats: {
    label: string;
    drawsmith: string;
    mermaid: string;
    asWritten: string;
    more: (lines: number) => string;
    docNote: string;
  };
  description: string;
  skip: string;
  nav: {
    label: string;
    docs: string;
    editor: string;
    examples: string;
    source: string;
    language: string;
    languageName: string;
    toDark: string;
    toLight: string;
    search: string;
    /** The source on GitHub, for a reader who hears the link. */
    sourceName: string;
  };
  hero: {
    title: string;
    lead: string;
    install: string;
    copy: string;
    copied: string;
    openEditor: string;
    readDocs: string;
  };
  stage: {
    label: string;
    reply: string;
    asText: string;
    drawing: string;
    streaming: string;
    loadingEditor: string;
    youNow: string;
    corrected: (line: number) => string;
    rewritten: string;
    undo: string;
    redo: string;
    replay: string;
    view: string;
    edit: string;
    canvasTitle: string;
  };
  ladder: {
    title: string;
    intro: string;
    tabs: string;
    render: {
      tab: string;
      title: string;
      body: string;
      caption: (bytes: string) => string;
      start: string;
    };
    view: {
      tab: string;
      title: string;
      body: string;
      fit: string;
      zoomIn: string;
      zoomOut: string;
    };
    edit: {
      tab: string;
      title: string;
      body: string;
      headless: string;
      headlessLink: string;
      loading: string;
    };
    size: string;
  };
  themes: {
    title: string;
    body: string;
    choose: string;
    names: {
      lineweight: string;
      dark: string;
      blueprint: string;
      classic: string;
    };
    notes: {
      lineweight: string;
      dark: string;
      blueprint: string;
      classic: string;
    };
  };
  kinds: {
    title: string;
    body: string;
    choose: string;
    source: string;
    document: string;
    names: Record<
      'sequence' | 'class' | 'er' | 'state' | 'mindmap' | 'org',
      KindWords
    >;
  };
  /** The formats the engine reads, each with the same small flow. */
  bring: {
    title: string;
    body: string;
    choose: string;
    tabs: Record<BringFormat, string>;
    /** Each drawing's title, for a reader who cannot see it. */
    drawn: Record<BringFormat, string>;
    /** What made each drawing, under it. */
    captions: Record<BringFormat, string>;
    read: string;
    pages: Record<Exclude<BringFormat, 'json'>, string>;
  };
  rtl: {
    title: string;
    body: string;
    choose: string;
    english: string;
    arabic: string;
  };
  files: {
    title: string;
    body: string;
    svg: string;
    png: string;
    working: string;
    made: (kind: string, size: string) => string;
    failed: string;
    yours: string;
    cli: string;
    browser: string;
  };
  facts: {
    title: string;
    body: string;
    rows: { term: string; value: string }[];
    licence: string;
    status: string;
    sheetTitle: string;
    sheetName: string;
    weightNote: string;
    end: string;
    examples: string;
  };
  /** What makes it fit a model's writing, as short facts. */
  proof: { title: string; body: string; points: Point[] };
  /** The whole apps of the examples, as pictures that lead to them. */
  apps: {
    title: string;
    body: string;
    all: string;
    items: Record<'wall' | 'atlas' | 'spindle', Point>;
  };
  footer: string;
  bytes: (n: number) => string;
  kb: (n: number) => string;
}

const en: Copy = {
  title: 'Drawsmith: diagrams a model can write and a person can fix',
  beta: 'Drawsmith is in beta, before version 1: the document format and the API may still change.',
  betaNote: {
    label: 'Before version 1',
    lead: 'Beta before version 1.',
    rest: 'The document format and the API may still change.',
    stable: 'What stays stable',
  },
  coming: {
    title: 'What is planned',
    body: 'Planned, not promised, and in no order. Some of it may land before version 1, and an item leaves this list when it ships.',
    roadmap: 'Read the roadmap',
    areas: {
      engine: 'Engine',
      viewer: 'Viewer',
      editor: 'Editor',
      export: 'Export',
      formats: 'Formats',
      docs: 'Docs',
      frameworks: 'Frameworks',
      assistants: 'Assistants',
    },
    items: {},
  },
  flow: {
    title: 'Diagrams that do something',
    body: 'Build a workflow builder on the same editor: your own step shapes with named points, cards drawn by your components, rules for which lines may join, checks over the drawing, and live state as marks that exported pictures show too. Drawsmith draws a workflow, checks it and shows its state. Running it is your engine’s job.',
    run: 'Run',
    running: 'Running',
    again: 'Run again',
    try: 'Try joining the end to a step: the rule says why not.',
    ended: 'The run took the yes branch and ended.',
    see: 'See the workflow builder',
    canvas: 'A small workflow, open in the editor',
    stepTypes: {
      trigger: 'Trigger',
      condition: 'Condition',
      action: 'Action',
      end: 'End',
    },
    states: { running: 'Running', done: 'Done', skipped: 'Skipped' },
    yes: 'yes',
    no: 'no',
    steps: {
      order: 'Order placed',
      stock: 'In stock?',
      charge: 'Charge the card',
      backorder: 'Back-order it',
      ship: 'Shipped',
    },
    reasons: {
      triggerInput: 'A trigger starts a workflow, so nothing leads into it.',
      endOutput: 'An end finishes the workflow, so nothing leads out of it.',
      outputToInput:
        'A line goes from a step’s output to another step’s input.',
      outputUsed: 'That output already has a line.',
      itself: 'A step cannot lead to itself.',
    },
  },
  editorPage: {
    title: 'Drawsmith editor',
    back: 'Back to Drawsmith',
    demo: 'A demo: nothing you draw here is saved.',
    textTitle: 'The diagram as Mermaid',
    file: 'checkout.mmd',
    png: 'PNG picture',
  },
  formats: {
    label: 'Format',
    drawsmith: 'Drawsmith',
    mermaid: 'Mermaid',
    asWritten: 'The reply as written',
    more: lines => `and ${lines} more lines`,
    docNote:
      'The document the editor holds, as it is now: Drawsmith’s own format, which keeps everything the drawing has.',
  },
  links: {
    licence: 'MIT licence',
    compatibility: 'Compatibility',
    changes: 'Changes',
  },

  description:
    'A headless, framework agnostic SVG diagram engine. It reads Mermaid, PlantUML, draw.io files and its own JSON document, and draws a diagram people can view and edit in the page, or that a server renders.',
  skip: 'Skip to the content',
  nav: {
    label: 'Site',
    docs: 'Docs',
    editor: 'Editor',
    examples: 'Examples',
    source: 'GitHub',
    language: 'العربية',
    languageName: 'Read this page in Arabic',
    toDark: 'Use dark mode',
    toLight: 'Use light mode',
    search: 'Search the docs',
    sourceName: 'Drawsmith on GitHub',
  },
  hero: {
    title: 'Diagrams a model can write and a person can fix.',
    lead: 'Drawsmith is a headless, framework agnostic SVG diagram engine. It reads Mermaid, PlantUML, draw.io files and its own JSON document, and draws a diagram people can view and edit. React components are ready to use, and the same engine runs with no framework or on a server with no browser.',
    install: 'Install with',
    copy: 'Copy',
    copied: 'Copied',
    openEditor: 'Open the editor',
    readDocs: 'Read the docs',
  },
  stage: {
    label: 'A model’s reply, drawn as it arrives, then edited',
    reply: 'The model’s reply',
    asText: 'The drawing, as Mermaid',
    drawing: 'Drawn as the text arrives',
    streaming: 'Arriving',
    loadingEditor: 'Opening the editor',
    youNow: 'Now you: drag a box, or double click one to rename it.',
    corrected: line =>
      `Line ${line} was corrected by hand in the editor. The rest is as the model wrote it.`,
    rewritten:
      'Written back from the drawing as it is now, so every change you make shows here.',
    undo: 'Undo',
    redo: 'Redo',
    replay: 'Play again',
    view: 'Viewing',
    edit: 'Editing',
    canvasTitle: 'The refund flow, open in the editor',
  },
  ladder: {
    title: 'Use only the part you need',
    intro:
      'Three layers, each built on the one before. Stop at the one that does the job: a picture from a server, a drawing in a page, or an editor people work in. A page ships only the code of the layer it uses.',
    tabs: 'Three ways to use it',
    render: {
      tab: 'Render',
      title: 'A string of SVG, anywhere JavaScript runs',
      body: '`renderDiagram` turns a Drawsmith document, its JSON text or Mermaid text into one standalone SVG string. It needs no React and no DOM, so it runs in Node, Bun, workers and build steps, and it never throws: the result says `ok`, `unsupported`, `empty` or `error`.',
      caption: bytes =>
        `${bytes} of SVG, drawn from the reply above when this page was built. Its colours are the page’s CSS variables.`,
      start: 'The start of result.svg',
    },
    view: {
      tab: 'View',
      title: 'One component in your page',
      body: '`<Diagram>` lays the text out in a worker and draws it as SVG elements. It pans with two fingers or a drag, zooms with a pinch or Ctrl and the wheel, leaves the page free to scroll, and reads its colours from CSS variables. Try it on this one.',
      fit: 'Fit',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
    },
    edit: {
      tab: 'Edit',
      title: 'An editor people work in, or your own',
      body: 'This is Lineweight’s editor, from a design system you copy into your app with shadcn and restyle. Selection, handles, guides, undo, the keyboard and the clipboard come from the engine, and every panel is built on public hooks.',
      headless:
        'Going headless: `EditorRoot`, `Canvas` and hooks such as `useSelection` and `useCommand`, with no interface of ours at all.',
      headlessLink: 'Read how',
      loading: 'Opening the editor',
    },
    size: 'gzipped',
  },
  themes: {
    title: 'Make it look like your product',
    body: 'Every colour the engine draws is a CSS variable, and every size and weight is in one `Theme` object. Change either and the same drawing follows at once, in light and dark.',
    choose: 'Theme',
    names: {
      lineweight: 'Lineweight',
      dark: 'Lineweight dark',
      blueprint: 'Blueprint',
      classic: 'Classic',
    },
    notes: {
      lineweight:
        'The design system’s own theme: ink on a near-white ground, eight pigments, square corners.',
      dark: 'The same theme in its dark mode, Lampblack: graphite lifted so lines still read on the dark ground.',
      blueprint:
        'An example of your own: white lines on a deep blue ground, thinner strokes, dashed lines.',
      classic:
        'The engine’s look before Lineweight, kept as a theme: teal, rounder and heavier.',
    },
  },
  kinds: {
    title: 'Thirteen kinds of diagram',
    body: 'Flowcharts, sequence, class, entity, state, requirement and C4 diagrams, user journeys, mind maps, timelines, kanban boards, org charts and network diagrams, and you can write a kind of your own. Each comes from its own document, most from the Mermaid you may already have and several from PlantUML, and its code loads only when a page draws one.',
    choose: 'Kinds of diagram',
    source: 'Mermaid',
    document: 'JSON document',
    names: {
      sequence: { name: 'Sequence', about: 'Who says what, in order.' },
      class: { name: 'Class', about: 'Types, fields and how they relate.' },
      er: { name: 'Entities', about: 'Tables and the keys between them.' },
      state: {
        name: 'State',
        about: 'What a thing can be, and what moves it on.',
      },
      mindmap: {
        name: 'Mind map',
        about: 'Ideas round one idea, laid out on both sides.',
      },
      org: {
        name: 'Org chart',
        about: 'Who reports to whom, from a JSON document.',
      },
    },
  },
  bring: {
    title: 'Bring the diagrams you already have',
    body: 'Mermaid text, PlantUML text and draw.io files are each read into the same document, and that document is written back out as Mermaid or as a draw.io file. PlantUML is read and never written. Each tab holds one small order flow in one format, drawn by that format’s own reader.',
    choose: 'Format',
    tabs: {
      mermaid: 'Mermaid',
      plantuml: 'PlantUML',
      drawio: 'draw.io',
      json: 'JSON',
    },
    drawn: {
      mermaid: 'The order flow, read from Mermaid',
      plantuml: 'The order flow, read from PlantUML',
      drawio: 'The order flow, read from a draw.io file',
      json: 'The order flow, from its JSON document',
    },
    captions: {
      mermaid: 'What `fromMermaid` reads from the text, laid out and drawn.',
      plantuml:
        'What `fromPlantUML` reads from the text, laid out and drawn, with PlantUML’s start and end.',
      drawio:
        'What `fromDrawio` reads from the file, each box drawn where the file placed it.',
      json: 'The document itself, drawn with no reader in between.',
    },
    read: 'How each format is read:',
    pages: {
      mermaid: 'Mermaid support',
      plantuml: 'PlantUML support',
      drawio: 'draw.io reading',
    },
  },
  rtl: {
    title: 'Arabic, right to left',
    body: 'Labels are measured in both scripts, a right-to-left diagram is laid out from the right, and a Latin word inside an Arabic line keeps its place. Switch this drawing’s language and watch it turn round.',
    choose: 'Language of the drawing',
    english: 'English',
    arabic: 'العربية',
  },
  files: {
    title: 'Out as files',
    body: 'Download the flow you edited at the top, as SVG or as PNG. Both are made here in your browser by `@drawsmith/export/browser`, with the fonts the drawing uses embedded. On a server or in CI, the command line does the same.',
    svg: 'Download SVG',
    png: 'Download PNG',
    working: 'Drawing the file',
    made: (kind, size) => `${kind}, ${size}, saved to your downloads.`,
    failed: 'The file could not be made in this browser.',
    yours: 'The flow from the top of the page, with your changes',
    cli: 'In a build step',
    browser: 'In the page',
  },
  facts: {
    title: 'The short of it',
    body: 'What it draws, what it reads and writes, and what it weighs, measured from the published packages.',
    rows: [
      {
        term: 'Draws',
        value:
          'Flowcharts, sequence, class, ER, state, requirement and C4 diagrams, user journeys, mind maps, timelines, kanban boards, org charts, network diagrams, and kinds of your own',
      },
      {
        term: 'Reads',
        value:
          'Its own JSON document, with a published schema, Mermaid text, bare or inside a chat reply, PlantUML text and draw.io files',
      },
      {
        term: 'Writes',
        value:
          'SVG in the page or as a string, PNG, PDF, its JSON document, Mermaid and draw.io files, from code, a command line or a Markdown plugin',
      },
      {
        term: 'Scripts',
        value: 'Latin and Arabic, left to right and right to left',
      },
    ],
    licence: 'Licence',
    status: 'Status',
    sheetTitle: 'Weight, gzipped',
    sheetName: 'Headless, framework agnostic SVG diagram engine',
    weightNote:
      'The viewer and the engine’s main entry. Layout, the Mermaid reader for the kind in hand and ELK’s worker load when a diagram needs them.',
    end: 'Start with one line',
    examples: 'See it all working',
  },
  proof: {
    title: 'Made for what a model writes',
    body: 'A model writes text, and text arrives in pieces and is sometimes wrong. Drawsmith takes it as it comes, draws what it can and says plainly what it could not.',
    points: [
      {
        name: 'Reads a chat reply',
        about:
          'Give it the whole reply. It finds the Mermaid inside the prose and the code fence, and reads that.',
      },
      {
        name: 'Draws while it arrives',
        about:
          'Each new piece of text is drawn as it lands. A box that is already there keeps its place.',
      },
      {
        name: 'Never throws',
        about:
          'A wrong field is repaired and named in a warning. A diagram type it does not read is reported, with its name.',
      },
      {
        name: 'A document with a schema',
        about:
          'Its own format is plain JSON with a published JSON Schema, for a model that writes structured output.',
      },
      {
        name: 'Then a person edits it',
        about:
          'The same drawing opens in an editor. People move, rename, restyle and connect, with undo and the keyboard.',
      },
      {
        name: 'Docs a model can read',
        about:
          'Every page of the docs has a Markdown copy, and each diagram can be told in words for a screen reader or a prompt.',
      },
    ],
  },
  apps: {
    title: 'Whole products built on it',
    body: 'Three apps built on the library, each with a look of its own. Open one, use it, and read its code.',
    all: 'See every example',
    items: {
      wall: {
        name: 'A wall of front end patterns',
        about:
          'Fifteen diagrams from one set of data, in four looks and two languages.',
      },
      atlas: {
        name: 'Atlas, a live system map',
        about:
          'Forty seven services with live figures, health as marks and a layout of its own.',
      },
      spindle: {
        name: 'Spindle, workflow automation',
        about:
          'Step cards, typed lines, runs that take real time and a log of every step.',
      },
    },
  },
  footer:
    'Drawsmith is open source under the MIT licence. Every diagram on this page is drawn by it, live.',
  bytes: n => `${n.toLocaleString('en')} bytes`,
  kb: n => `${n.toLocaleString('en', { maximumFractionDigits: 1 })} kB`,
};

const ar: Copy = {
  title: 'Drawsmith: مخططات يكتبها النموذج ويصحّحها الإنسان',
  beta: 'Drawsmith في مرحلة تجريبية قبل الإصدار الأول: قد تتغيّر صيغة المستند وواجهة البرمجة بعد.',
  betaNote: {
    label: 'قبل الإصدار الأول',
    lead: 'نسخة تجريبية قبل الإصدار الأول.',
    rest: 'قد تتغيّر صيغة المستند وواجهة البرمجة بعد.',
    stable: 'ما يبقى ثابتًا',
  },
  coming: {
    title: 'ما هو مخطّط له',
    body: 'مخطّط له لا موعود به، وبلا ترتيب. قد يصل بعضه قبل الإصدار الأول، ويُحذف البند من القائمة حين يُنجز.',
    roadmap: 'اقرأ خارطة الطريق',
    areas: {
      engine: 'المحرّك',
      viewer: 'العارض',
      editor: 'المحرّر',
      export: 'التصدير',
      formats: 'الصيغ',
      docs: 'التوثيق',
      frameworks: 'أطر العمل',
      assistants: 'المساعدات',
    },
    items: {
      vue: 'Vue',
      svelte: 'Svelte',
      angular: 'Angular',
      'web-component': 'مكوّن ويب',
      'family-trees': 'أشجار العائلة',
      'fault-trees': 'أشجار الأعطال',
      swimlanes: 'مسارات سباحة تحفظ خطواتها',
      'rich-text': 'نص منسّق داخل التسميات',
      layers: 'الطبقات',
      pages: 'الصفحات',
      rotation: 'قلب الأشكال',
      'mermaid-format': 'ترتيب نص Mermaid وتلوينه',
      freehand: 'الرسم الحر',
      charts: 'مخططات بيانية من Mermaid',
      venn: 'مخططات فن',
      'guide-lines': 'خطوط الإرشاد، مفحوصة في كل حالة',
      'own-plugins': 'إضافات من صنعك',
      'behaviours-you-choose': 'اختيار السلوكيات المضمّنة التي تُحمَّل',
      packs: 'حزم مستقلة تُثبَّت عند الحاجة',
      contributing: 'دليل المساهمة',
      'assistant-skills': 'مهارات لمساعدات البرمجة',
      'more-docs': 'مزيد من الأدلة وصفحات المرجع',
      'online-sandbox': 'الأمثلة في بيئة تجريب على الإنترنت',
      'docs-arabic': 'التوثيق بالعربية',
    },
  },
  flow: {
    title: 'مخططات تؤدّي عملًا',
    body: 'ابنِ أداة لمسارات العمل على المحرّر نفسه: أشكال خطوات من صنعك بنقاط مسمّاة، وبطاقات ترسمها مكوّناتك، وقواعد لما يجوز وصله، وفحوص على الرسم، وحالة حيّة علاماتٍ تظهر في الصور المصدَّرة أيضًا. Drawsmith يرسم مسار العمل ويفحصه ويعرض حالته، أما تشغيله فعمل محرّكك أنت.',
    run: 'شغّل',
    running: 'يعمل',
    again: 'شغّل من جديد',
    try: 'جرّب وصل النهاية بخطوة: تقول القاعدة لماذا لا.',
    ended: 'سلك التشغيل فرع «نعم» وانتهى.',
    see: 'شاهد أداة مسارات العمل',
    canvas: 'مسار عمل صغير مفتوحًا في المحرّر',
    stepTypes: {
      trigger: 'مُطلِق',
      condition: 'شرط',
      action: 'إجراء',
      end: 'نهاية',
    },
    states: { running: 'يعمل', done: 'تم', skipped: 'تُخطّي' },
    yes: 'نعم',
    no: 'لا',
    steps: {
      order: 'تم الطلب',
      stock: 'متوفّر؟',
      charge: 'اخصم من البطاقة',
      backorder: 'اطلبه لاحقًا',
      ship: 'شُحن',
    },
    reasons: {
      triggerInput: 'المُطلِق يبدأ المسار، فلا يقود إليه شيء.',
      endOutput: 'النهاية تُتمّ المسار، فلا يخرج منها شيء.',
      outputToInput: 'يمضي الخط من مخرج خطوة إلى مدخل خطوة أخرى.',
      outputUsed: 'لهذا المخرج خط بالفعل.',
      itself: 'لا تقود الخطوة إلى نفسها.',
    },
  },
  editorPage: {
    title: 'محرّر Drawsmith',
    back: 'العودة إلى Drawsmith',
    demo: 'عرض تجريبي: لا يُحفظ شيء مما ترسمه هنا.',
    textTitle: 'المخطط بصيغة Mermaid',
    file: 'checkout.mmd',
    png: 'صورة PNG',
  },
  formats: {
    label: 'الصيغة',
    drawsmith: 'Drawsmith',
    mermaid: 'Mermaid',
    asWritten: 'الردّ كما كُتب',
    more: lines => `و${lines.toLocaleString('ar-EG')} سطرًا أخرى`,
    docNote:
      'المستند الذي يحمله المحرّر كما هو الآن: صيغة Drawsmith الخاصة، التي تحفظ كل ما في الرسم.',
  },
  links: {
    licence: 'رخصة MIT',
    compatibility: 'التوافق',
    changes: 'التغييرات',
  },

  description:
    'محرّك مخططات SVG لتطبيقات React لا يفرض واجهة. يدخله مستنده JSON الخاص أو نص Mermaid، ويخرج منه رسم يعرضه الناس ويعدّلونه في الصفحة أو على الخادم.',
  skip: 'انتقل إلى المحتوى',
  nav: {
    label: 'الموقع',
    docs: 'التوثيق',
    editor: 'المحرّر',
    examples: 'الأمثلة',
    source: 'GitHub',
    language: 'English',
    languageName: 'Read this page in English',
    toDark: 'استعمل الوضع الداكن',
    toLight: 'استعمل الوضع الفاتح',
    search: 'ابحث في التوثيق',
    sourceName: 'Drawsmith على GitHub',
  },
  hero: {
    title: 'مخططات يكتبها النموذج، ويصحّحها الإنسان بيده.',
    lead: 'Drawsmith محرّك مخططات SVG لتطبيقات React، لا يفرض عليك واجهة. يدخله مستنده JSON الخاص أو نص Mermaid، ويخرج منه رسم يعرضه مستخدموك ويعدّلونه في الصفحة، أو يرسمه خادمك من دون متصفح.',
    install: 'التثبيت عبر',
    copy: 'نسخ',
    copied: 'نُسخ',
    openEditor: 'افتح المحرّر',
    readDocs: 'اقرأ التوثيق',
  },
  stage: {
    label: 'ردّ من النموذج يُرسم وهو يصل، ثم يُعدَّل',
    reply: 'ردّ النموذج',
    asText: 'الرسم بصيغة Mermaid',
    drawing: 'يُرسم والنص يصل',
    streaming: 'يصل الآن',
    loadingEditor: 'يُفتح المحرّر',
    youNow: 'جرّب بنفسك: اسحب مربعًا، أو انقر عليه مرتين لتغيّر اسمه.',
    corrected: line =>
      `صُحّح السطر ${line.toLocaleString('ar-EG')} باليد داخل المحرّر، وكل ما عداه كما كتبه النموذج.`,
    rewritten: 'مكتوب من الرسم كما هو الآن، فكل تغيير تجريه يظهر هنا.',
    undo: 'تراجع',
    redo: 'إعادة',
    replay: 'شغّل من جديد',
    view: 'عرض',
    edit: 'تحرير',
    canvasTitle: 'مسار الاسترداد مفتوحًا في المحرّر',
  },
  ladder: {
    title: 'خذ منه بقدر ما تحتاج',
    intro:
      'ثلاث درجات، كل واحدة تقوم على التي قبلها. توقّف عند ما يكفيك: صورة من الخادم، أو رسم في صفحة، أو محرّر يعمل فيه الناس.',
    tabs: 'ثلاث طرق لاستعماله',
    render: {
      tab: 'الرسم',
      title: 'نص SVG، أينما تعمل JavaScript',
      body: 'تحوّل `renderDiagram` مستند Drawsmith أو نصّه JSON أو نص Mermaid إلى نص SVG واحد قائم بذاته. لا تحتاج React ولا DOM، فتعمل في Node وBun وعمّال الويب وخطوات البناء، ولا ترمي استثناءً أبدًا: النتيجة `ok` أو `unsupported` أو `empty` أو `error`.',
      caption: bytes =>
        `${bytes} من SVG، رُسمت من الردّ أعلاه حين بُنيت هذه الصفحة. ألوانها متغيّرات CSS في الصفحة.`,
      start: 'بداية result.svg',
    },
    view: {
      tab: 'العرض',
      title: 'مكوّن واحد في صفحتك',
      body: 'يرتّب `<Diagram>` النص في عامل ويب ويرسمه عناصر SVG. يتحرّك بإصبعين أو بالسحب، ويُكبَّر بالقرص أو بـ Ctrl مع العجلة، ويترك الصفحة حرّة في التمرير، ويأخذ ألوانه من متغيّرات CSS. جرّبه على هذا الرسم.',
      fit: 'ملاءمة',
      zoomIn: 'تكبير',
      zoomOut: 'تصغير',
    },
    edit: {
      tab: 'التحرير',
      title: 'محرّر يعمل فيه الناس، أو محرّرك أنت',
      body: 'هذا محرّر Lineweight، من نظام تصميم تنسخه إلى تطبيقك عبر shadcn وتعيد تنسيقه. التحديد والمقابض والأدلة والتراجع ولوحة المفاتيح والحافظة كلها من المحرّك، وكل لوحة فيه مبنية على خطافات عامة.',
      headless:
        'من دون واجهة: `EditorRoot` و`Canvas` وخطافات مثل `useSelection` و`useCommand`، بلا شيء من واجهتنا.',
      headlessLink: 'اقرأ الطريقة',
      loading: 'يُفتح المحرّر',
    },
    size: 'مضغوطًا',
  },
  themes: {
    title: 'المظهر لك',
    body: 'كل لون يرسمه المحرّك متغيّر CSS، وكل مقاس ووزن في كائن `Theme` واحد. غيّر أيًّا منهما فيتبعه الرسم نفسه فورًا، في الوضعين الفاتح والداكن.',
    choose: 'المظهر',
    names: {
      lineweight: 'Lineweight',
      dark: 'Lineweight الداكن',
      blueprint: 'المخطط الأزرق',
      classic: 'الكلاسيكي',
    },
    notes: {
      lineweight:
        'مظهر نظام التصميم نفسه: حبر على أرضية شبه بيضاء، وثمانية أصباغ، وزوايا قائمة.',
      dark: 'المظهر نفسه في وضعه الداكن: الرمادي أفتح قليلًا لتبقى الخطوط واضحة على الأرضية الداكنة.',
      blueprint:
        'مثال لمظهر من صنعك: خطوط بيضاء على أرضية زرقاء داكنة، وخطوط أرقّ ومتقطّعة.',
      classic:
        'مظهر المحرّك قبل Lineweight، محفوظًا مظهرًا: أخضر مزرقّ، وزوايا أكثر استدارة، وخطوط أثقل.',
    },
  },
  kinds: {
    title: 'أكثر من مخططات انسيابية',
    body: 'التسلسل والأصناف والكيانات والحالات والخرائط الذهنية والهياكل التنظيمية، كلٌّ من مستنده الخاص أو من نص Mermaid الذي قد يكون لديك. لكل نوع ترتيبه الخاص، ولا تُحمَّل شيفرته إلا حين ترسم الصفحة واحدًا منه.',
    choose: 'أنواع المخططات',
    source: 'Mermaid',
    document: 'مستند JSON',
    names: {
      sequence: { name: 'التسلسل', about: 'من يقول ماذا، وبأي ترتيب.' },
      class: { name: 'الأصناف', about: 'الأنواع وحقولها وما بينها.' },
      er: { name: 'الكيانات', about: 'الجداول والمفاتيح التي تربطها.' },
      state: { name: 'الحالات', about: 'ما يمكن أن يكونه الشيء، وما ينقله.' },
      mindmap: {
        name: 'خريطة ذهنية',
        about: 'أفكار حول فكرة، موزّعة على الجانبين.',
      },
      org: { name: 'هيكل تنظيمي', about: 'من يتبع من، من مستند JSON.' },
    },
  },
  bring: {
    title: 'Bring the diagrams you already have',
    body: 'Mermaid text, PlantUML text and draw.io files are each read into the same document, and that document is written back out as Mermaid or as a draw.io file. PlantUML is read and never written. Each tab holds one small order flow in one format, drawn by that format’s own reader.',
    choose: 'Format',
    tabs: {
      mermaid: 'Mermaid',
      plantuml: 'PlantUML',
      drawio: 'draw.io',
      json: 'JSON',
    },
    drawn: {
      mermaid: 'The order flow, read from Mermaid',
      plantuml: 'The order flow, read from PlantUML',
      drawio: 'The order flow, read from a draw.io file',
      json: 'The order flow, from its JSON document',
    },
    captions: {
      mermaid: 'What `fromMermaid` reads from the text, laid out and drawn.',
      plantuml:
        'What `fromPlantUML` reads from the text, laid out and drawn, with PlantUML’s start and end.',
      drawio:
        'What `fromDrawio` reads from the file, each box drawn where the file placed it.',
      json: 'The document itself, drawn with no reader in between.',
    },
    read: 'How each format is read:',
    pages: {
      mermaid: 'Mermaid support',
      plantuml: 'PlantUML support',
      drawio: 'draw.io reading',
    },
  },
  rtl: {
    title: 'العربية، من اليمين إلى اليسار',
    body: 'تُقاس التسميات بالخطّين، ويُرتَّب المخطط المكتوب من اليمين إلى اليسار بدءًا من اليمين، وتبقى الكلمة اللاتينية في مكانها داخل السطر العربي. بدّل لغة هذا الرسم وانظر إليه ينقلب.',
    choose: 'لغة الرسم',
    english: 'English',
    arabic: 'العربية',
  },
  files: {
    title: 'ملفات جاهزة',
    body: 'نزّل المسار الذي عدّلته في أعلى الصفحة، بصيغة SVG أو PNG. يُصنع الملفّان هنا في متصفحك عبر `@drawsmith/export/browser`، وفيهما الخطوط التي يستعملها الرسم. وعلى الخادم أو في التكامل المستمر يفعل سطر الأوامر الشيء نفسه.',
    svg: 'نزّل SVG',
    png: 'نزّل PNG',
    working: 'يُرسم الملف',
    made: (kind, size) => `${kind}، ${size}، حُفظ في التنزيلات.`,
    failed: 'تعذّر صنع الملف في هذا المتصفح.',
    yours: 'المسار من أعلى الصفحة، بتعديلاتك',
    cli: 'في خطوة البناء',
    browser: 'في الصفحة',
  },
  facts: {
    title: 'باختصار',
    body: 'ما يرسمه، وما يقرؤه ويكتبه، وكم يزن، مقيسًا من الحزم المنشورة.',
    rows: [
      {
        term: 'يرسم',
        value:
          'المخططات الانسيابية، والتسلسل والأصناف والكيانات والحالات، والخرائط الذهنية، والهياكل التنظيمية، ومخططات الشبكات',
      },
      {
        term: 'يقرأ',
        value:
          'مستنده JSON الخاص بمخطط منشور، ونص Mermaid وحده أو داخل ردّ محادثة، ونص PlantUML، وملفات draw.io',
      },
      {
        term: 'يكتب',
        value:
          'SVG في الصفحة أو نصًّا، وPNG، ومستنده JSON، وMermaid، وملفات draw.io، وسطر أوامر، وإضافة Markdown',
      },
      {
        term: 'الكتابة',
        value: 'اللاتينية والعربية، من اليسار إلى اليمين ومن اليمين إلى اليسار',
      },
    ],
    licence: 'الرخصة',
    status: 'الحالة',
    sheetTitle: 'الوزن، مضغوطًا',
    sheetName: 'محرّك مخططات SVG لتطبيقات React',
    weightNote:
      'العارض والمدخل الرئيسي للمحرّك. أما الترتيب وقارئ Mermaid للنوع المطلوب وعامل ELK فتُحمَّل حين يحتاجها مخطط.',
    end: 'ابدأ بسطر واحد',
    examples: 'شاهده كله يعمل',
  },
  proof: {
    title: 'مصنوعة لما يكتبه النموذج',
    body: 'النموذج يكتب نصًّا، والنص يصل على دفعات وقد يخطئ. ترسم Drawsmith ما يصل وتقول بوضوح ما لم تستطع رسمه.',
    points: [
      {
        name: 'تقرأ ردّ المحادثة',
        about: 'أعطها الرد كاملًا، فتجد نص Mermaid داخله وتقرؤه.',
      },
      {
        name: 'ترسم أثناء الوصول',
        about: 'كل جزء جديد من النص يُرسم عند وصوله، وما رُسم يبقى في مكانه.',
      },
      {
        name: 'لا ترمي خطأً',
        about: 'الحقل الخاطئ يُصلَح ويُذكر في تنبيه، والنوع غير المقروء يُسمّى.',
      },
      { name: 'مستند له مخطط', about: 'صيغتها JSON بسيط له مخطط JSON منشور.' },
      {
        name: 'ثم يعدّله الإنسان',
        about: 'الرسم نفسه يفتح في محرر، بالتراجع ولوحة المفاتيح.',
      },
      {
        name: 'توثيق يقرؤه النموذج',
        about: 'لكل صفحة من التوثيق نسخة Markdown.',
      },
    ],
  },
  apps: {
    title: 'منتجات كاملة، لا صور فقط',
    body: 'ثلاثة تطبيقات مبنية على المكتبة، لكل منها مظهره.',
    all: 'كل الأمثلة',
    items: {
      wall: {
        name: 'جدار أنماط الواجهات',
        about: 'خمسة عشر مخططًا من بيانات واحدة.',
      },
      atlas: {
        name: 'Atlas، خريطة نظام حيّة',
        about: 'سبع وأربعون خدمة بأرقام حيّة.',
      },
      spindle: {
        name: 'Spindle، أتمتة سير العمل',
        about: 'خطوات تعمل وسجل لكل خطوة.',
      },
    },
  },
  footer:
    'Drawsmith مفتوح المصدر برخصة MIT. كل مخطط في هذه الصفحة يرسمه هو، مباشرة.',
  bytes: n => `${n.toLocaleString('ar-EG')} بايت`,
  kb: n => `${n.toLocaleString('ar-EG', { maximumFractionDigits: 1 })} ك.ب`,
};

/** The page's words, by language. */
export const COPY: Record<Lang, Copy> = { en, ar };
