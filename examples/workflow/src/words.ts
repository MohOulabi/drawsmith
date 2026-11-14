// Every word the page says that the editor does not, in English and in
// Arabic. The editor's own words come from the registry's dictionaries.

import type { Reasons } from './workflow/connections';
import type { Kind } from './workflow/kinds';
import type { ProblemCode } from './workflow/problems';
import type { LogLine } from './workflow/run-log';

export type Lang = 'en' | 'ar';

/** A step's state as its chip and the log name it. */
export type Status = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';

export interface Words {
  title: string;
  fileName: string;
  kinds: Record<Kind, string>;
  /** What a new step of each kind is called. */
  newStep: Record<Kind, string>;
  /** A number as the page writes it, for a step's name. */
  number: (n: number) => string;
  status: Record<Status, string>;
  off: string;
  /** The switch in a card: turns the step on or off. */
  enabled: (name: string) => string;
  /** Names of output points, as the cards show them. */
  ports: Record<string, string>;
  /** The settings' names, and the choices' words. */
  fields: Record<string, string>;
  choices: Record<string, string>;
  /** One line on what a step is set to do. */
  summary: Record<Kind, (s: Record<string, string | number>) => string>;
  stepSettings: string;
  name: string;
  moreSettings: string;
  steps: string;
  run: string;
  stop: string;
  seed: string;
  log: string;
  logEmpty: string;
  line: (l: LogLine) => string;
  seconds: (ms: number) => string;
  problems: string;
  noProblems: string;
  problem: Record<ProblemCode, (name: string, branch: string) => string>;
  reasons: Reasons;
  open: string;
  save: string;
  autoLayout: string;
  opened: string;
  notOpened: string;
  exportNote: string;
  /** The PNG exporter's name in the export dialog. */
  png: string;
  /** The workflow's delete, which keeps the flow joined, as a command
   *  palette lists it. */
  deleteSteps: string;
  /** The button beside a selected step that adds the step after it. */
  nextStep: string;
}

const EN: Words = {
  title: 'Workflow builder',
  fileName: 'order.workflow.json',
  kinds: {
    trigger: 'Trigger',
    action: 'Action',
    condition: 'Condition',
    wait: 'Wait',
    end: 'End',
  },
  newStep: {
    trigger: 'New trigger',
    action: 'New action',
    condition: 'New condition',
    wait: 'New wait',
    end: 'New end',
  },
  number: String,
  status: {
    waiting: 'Waiting',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    skipped: 'Skipped',
  },
  off: 'Off',
  enabled: name => `${name} is on`,
  ports: {
    next: 'next',
    done: 'done',
    failed: 'failed',
    yes: 'yes',
    no: 'no',
  },
  fields: {
    event: 'Starts when',
    source: 'From',
    service: 'Service',
    task: 'Task',
    fails: 'In this run it fails',
    question: 'Question',
    chance: 'Chance of yes (%)',
    seconds: 'Seconds',
    reason: 'Waiting',
    outcome: 'Outcome',
  },
  choices: {
    order: 'an order is placed',
    schedule: 'every hour',
    webhook: 'a webhook is called',
    never: 'never',
    sometimes: 'sometimes',
    always: 'always',
    success: 'success',
    cancelled: 'cancelled',
  },
  summary: {
    trigger: s => `When ${EN_CHOICE(s.event)} in ${s.source || 'any source'}`,
    action: s => `${s.service}: ${s.task}`,
    condition: s => `${s.question} (yes ${s.chance}%)`,
    wait: s => `Waits ${s.seconds} s ${s.reason}`,
    end: s => `Ends in ${EN_CHOICE(s.outcome)}`,
  },
  stepSettings: 'Step',
  name: 'Name',
  moreSettings: 'Look and place',
  steps: 'Steps',
  run: 'Run',
  stop: 'Stop',
  seed: 'Seed',
  log: 'Run log',
  logEmpty: 'Run the workflow to see what each step does.',
  line: l => {
    const n = l.name ?? '';
    switch (l.key) {
      case 'start':
        return 'The run starts.';
      case 'done':
        return `${n} is done.`;
      case 'failed':
        return `${n} failed.`;
      case 'chose':
        return `${n} answered ${l.detail}.`;
      case 'off':
        return `${n} is off, so it is passed over.`;
      case 'waited':
        return `${n} has waited.`;
      case 'ended':
        return `${n}: the order ends in ${EN_CHOICE(l.detail)}.`;
      case 'nowhere':
        return `${n} has no line from ${l.detail}, so this way stops.`;
      case 'threw':
        return `${n} failed: ${l.detail}`;
      case 'no-output':
        return `${n} failed: it has no output named “${l.detail}”.`;
      case 'no-handler':
        return `${n} failed: nothing runs a step of its kind.`;
      case 'finished':
        return 'The run is over.';
      case 'halted':
        return 'The run stops at the failure.';
      case 'limit':
        return `The run stopped after ${l.detail} steps, the most one run takes.`;
      case 'stopped':
        return 'The run was stopped.';
      case 'refused':
        return 'The run cannot start until these are put right:';
      case 'problem':
        return EN.problem[l.detail as ProblemCode](
          n,
          EN.ports[l.branch ?? ''] ?? l.branch ?? ''
        );
    }
  },
  seconds: ms => `${(ms / 1000).toFixed(1)} s`,
  problems: 'Problems',
  noProblems: 'No problems: the workflow can run.',
  problem: {
    'no-trigger': () => 'The workflow has no trigger.',
    unreached: name => `Nothing reaches ${name}.`,
    'branch-missing': (name, branch) => `${name} has no line for ${branch}.`,
  },
  reasons: {
    triggerInput: 'a trigger takes no input',
    endOutput: 'an end has no output',
    outputToInput: 'a line goes from an output to an input',
    outputUsed: 'that output already has a line',
    itself: 'a step cannot connect to itself',
    loop: 'that would make a loop with no wait in it',
  },
  open: 'Open',
  save: 'Save',
  autoLayout: 'Auto layout',
  opened: 'Workflow opened.',
  notOpened: 'That file is not a workflow.',
  nextStep: 'Add next step',
  exportNote:
    "Pictures draw each step's icon and name; Mermaid lists what it cannot keep.",
  png: 'PNG picture',
  deleteSteps: 'Delete, keeping the flow joined',
};

function EN_CHOICE(value: string | number | undefined): string {
  return EN.choices[String(value)] ?? String(value ?? '');
}

const AR_CHOICES: Record<string, string> = {
  order: 'وصول طلب',
  schedule: 'كل ساعة',
  webhook: 'استدعاء رابط',
  never: 'أبدًا',
  sometimes: 'أحيانًا',
  always: 'دائمًا',
  success: 'النجاح',
  cancelled: 'الإلغاء',
};
const arChoice = (v: string | number | undefined) =>
  AR_CHOICES[String(v)] ?? String(v ?? '');
// Western digits, named rather than left to the runtime's locale data, so
// a page and a script in any engine write a number alike.
const AR_NUMBER = new Intl.NumberFormat('ar-u-nu-latn');
const AR_PORTS: Record<string, string> = {
  next: 'التالي',
  done: 'تم',
  failed: 'تعذّر',
  yes: 'نعم',
  no: 'لا',
};

const AR: Words = {
  title: 'منشئ سير العمل',
  fileName: 'الطلب.workflow.json',
  kinds: {
    trigger: 'بداية',
    action: 'إجراء',
    condition: 'شرط',
    wait: 'انتظار',
    end: 'نهاية',
  },
  newStep: {
    trigger: 'بداية جديدة',
    action: 'إجراء جديد',
    condition: 'شرط جديد',
    wait: 'انتظار جديد',
    end: 'نهاية جديدة',
  },
  number: n => AR_NUMBER.format(n),
  status: {
    waiting: 'بالانتظار',
    running: 'قيد التشغيل',
    done: 'تم',
    failed: 'تعذّر',
    skipped: 'تم تخطيه',
  },
  off: 'متوقف',
  enabled: name => `${name} مفعّل`,
  ports: AR_PORTS,
  fields: {
    event: 'يبدأ عند',
    source: 'المصدر',
    service: 'الخدمة',
    task: 'المهمة',
    fails: 'يتعذّر في هذا التشغيل',
    question: 'السؤال',
    chance: 'احتمال نعم (٪)',
    seconds: 'الثواني',
    reason: 'الانتظار',
    outcome: 'النتيجة',
  },
  choices: AR_CHOICES,
  summary: {
    trigger: s => `عند ${arChoice(s.event)} من ${s.source || 'أي مصدر'}`,
    action: s => `${s.service}: ${s.task}`,
    condition: s =>
      `${s.question} (نعم ${AR_NUMBER.format(Number(s.chance))}٪)`,
    wait: s => `ينتظر ${AR_NUMBER.format(Number(s.seconds))} ث ${s.reason}`,
    end: s => `ينتهي بـ${arChoice(s.outcome)}`,
  },
  stepSettings: 'الخطوة',
  name: 'الاسم',
  moreSettings: 'المظهر والموضع',
  steps: 'الخطوات',
  run: 'تشغيل',
  stop: 'إيقاف',
  seed: 'البذرة',
  log: 'سجل التشغيل',
  logEmpty: 'شغّل سير العمل لترى ما تفعله كل خطوة.',
  line: l => {
    const n = l.name ?? '';
    switch (l.key) {
      case 'start':
        return 'بدأ التشغيل.';
      case 'done':
        return `${n}: تم.`;
      case 'failed':
        return `${n}: تعذّر.`;
      case 'chose':
        return `${n}: الجواب ${l.detail === 'yes' ? 'نعم' : 'لا'}.`;
      case 'off':
        return `${n}: متوقف، فتم تخطيه.`;
      case 'waited':
        return `${n}: انتهى الانتظار.`;
      case 'ended':
        return `${n}: ينتهي الطلب بـ${arChoice(l.detail)}.`;
      case 'nowhere':
        return `${n}: لا خط عند «${AR_PORTS[l.detail ?? ''] ?? l.detail}»، فيتوقف هذا المسار.`;
      case 'threw':
        return `${n}: تعذّر: ${l.detail}`;
      case 'no-output':
        return `${n}: تعذّر، فلا مخرج باسم «${l.detail}».`;
      case 'no-handler':
        return `${n}: تعذّر، فلا شيء يشغّل خطوة من نوعها.`;
      case 'finished':
        return 'انتهى التشغيل.';
      case 'halted':
        return 'توقف التشغيل عند التعذّر.';
      case 'limit':
        return `توقف التشغيل بعد ${AR_NUMBER.format(Number(l.detail))} خطوة، وهو أقصى ما يبلغه تشغيل واحد.`;
      case 'stopped':
        return 'أُوقف التشغيل.';
      case 'refused':
        return 'لا يبدأ التشغيل حتى تُصلح هذه:';
      case 'problem':
        return AR.problem[l.detail as ProblemCode](n, l.branch ?? '');
    }
  },
  seconds: ms => `${AR_NUMBER.format(Number((ms / 1000).toFixed(1)))} ث`,
  problems: 'المشكلات',
  noProblems: 'لا مشكلات: يمكن تشغيل سير العمل.',
  problem: {
    'no-trigger': () => 'لا بداية لسير العمل.',
    unreached: name => `لا شيء يصل إلى ${name}.`,
    'branch-missing': (name, branch) =>
      `${name}: لا خط عند «${AR_PORTS[branch] ?? branch}».`,
  },
  reasons: {
    triggerInput: 'لا يدخل خط إلى البداية',
    endOutput: 'لا يخرج خط من النهاية',
    outputToInput: 'يمتد الخط من مخرج إلى مدخل',
    outputUsed: 'لهذا المخرج خط بالفعل',
    itself: 'لا تتصل خطوة بنفسها',
    loop: 'سيصنع هذا حلقة لا انتظار فيها',
  },
  open: 'فتح',
  save: 'حفظ',
  autoLayout: 'تخطيط تلقائي',
  opened: 'تم فتح سير العمل.',
  notOpened: 'هذا الملف ليس سير عمل.',
  nextStep: 'إضافة الخطوة التالية',
  exportNote: 'ترسم الصور أيقونة كل خطوة واسمها، وتذكر Mermaid ما لا تحفظه.',
  png: 'صورة PNG',
  deleteSteps: 'حذف مع إبقاء التسلسل متصلًا',
};

export const WORDS: Record<Lang, Words> = { en: EN, ar: AR };
