// Every word the page says that the editor does not, in English and in
// Arabic: the step types and their ports, the run panel, and each line of
// the run's log. The editor's own words come from the registry's
// dictionaries, and the refusals and findings in Arabic from the
// registry's words for the workflow package.

import type { WorkflowLabels } from '@drawsmith/workflow';
import type { LogLine as RunLogLine } from '@/components/workflow/run-log';
import { WORKFLOW_LABELS_AR } from '@/components/workflow/workflow-labels-ar';
import { arabicNumber } from '@/lib/arabic-count';

export type Lang = 'en' | 'ar';

/** The eight step types, in the order the rail offers them. */
export const STEP_TYPE_NAMES = [
  'request',
  'route',
  'parallel',
  'approve',
  'check',
  'reminder',
  'join',
  'record',
] as const;
export type StepTypeName = (typeof STEP_TYPE_NAMES)[number];

/** One line of the run's log, as data the words turn into a sentence:
 *  the run panel's line, with the page's own keys and a request. */
export interface LogLine extends RunLogLine {
  key:
    | 'start'
    | 'refused'
    | 'finding'
    | 'requested'
    | 'routed'
    | 'split'
    | 'asked'
    | 'answered'
    | 'checked'
    | 'reminded'
    | 'no-reminder'
    | 'joined'
    | 'recorded'
    | 'failed'
    | 'held'
    | 'ended';
  /** A request's who, amount and what, for the line that says it. */
  request?: { who: string; amount: number; what: string };
}

export interface Words {
  title: string;
  /** The words given to `defineSteps`: the kind's name, the types' and
   *  ports' names and, in Arabic, the refusals and findings. */
  labels: Partial<WorkflowLabels>;
  /** What a new step of each type is called. */
  newStep: Record<StepTypeName, string>;
  run: string;
  stop: string;
  reset: string;
  problems: string;
  noProblems: string;
  log: string;
  logEmpty: string;
  /** The question a held approval puts, with its person's name. */
  question: (approver: string, step: string) => string;
  approve: string;
  reject: string;
  seconds: (ms: number) => string;
  line: (line: LogLine) => string;
  /** The settings' names in the inspector, and its own words. */
  fields: Record<string, string>;
  stepSettings: string;
  name: string;
  more: string;
}

/** The ports' words, shared by both languages' key lists. */
const PORTS_EN = {
  'route.under': 'under the limit',
  'route.over': 'over the limit',
  'parallel.branches': 'branches',
  'approve.decision': 'decision',
  'check.result': 'result',
  'join.decision': 'decision',
  'join.check': 'budget',
  out: 'out',
  in: 'in',
};

const TYPES_EN: Record<StepTypeName, string> = {
  request: 'Request',
  route: 'Route by amount',
  parallel: 'In parallel',
  approve: 'Approval',
  check: 'Budget check',
  reminder: 'Reminder',
  join: 'Wait for both',
  record: 'Record',
};

const TYPES_AR: Record<StepTypeName, string> = {
  request: 'طلب',
  route: 'توجيه حسب المبلغ',
  parallel: 'بالتوازي',
  approve: 'موافقة',
  check: 'فحص الميزانية',
  reminder: 'تذكير',
  join: 'انتظار الاثنين',
  record: 'تسجيل',
};

const en: Words = {
  title: 'Approvals',
  labels: {
    kind: 'Approval flow',
    stepTypes: TYPES_EN,
    ports: PORTS_EN,
  },
  newStep: TYPES_EN,
  run: 'Run',
  stop: 'Stop',
  reset: 'Clear the run',
  problems: 'Problems',
  noProblems: 'Nothing to fix. The flow can run.',
  log: 'Run',
  logEmpty: 'Press Run to send the request through the flow.',
  question: (approver, step) => `${step}: does ${approver} approve?`,
  approve: 'Approve',
  reject: 'Reject',
  seconds: ms => `${(ms / 1000).toFixed(1)} s`,
  line: l => {
    const n = l.name ?? '';
    switch (l.key) {
      case 'start':
        return 'The run starts.';
      case 'refused':
        return 'The flow cannot run yet:';
      case 'finding':
        return l.text ?? '';
      case 'requested':
        return `${n}: ${l.request?.who} asks for ${l.request?.amount.toLocaleString('en')} for ${l.request?.what}.`;
      case 'routed':
        return `${n}: ${l.detail === 'under' ? 'under the limit' : 'over the limit'}.`;
      case 'split':
        return `${n}: the branches start together.`;
      case 'asked':
        return `${n} waits for ${l.detail ?? ''}.`;
      case 'answered':
        return `${n}: ${l.detail === 'approved' ? 'approved' : 'rejected'}.`;
      case 'checked':
        return `${n}: ${l.detail === 'within' ? 'within the budget' : 'over the budget'}.`;
      case 'reminded':
        return `${n}: reminded ${l.detail ?? ''}.`;
      case 'no-reminder':
        return `${n}: already answered, no reminder sent.`;
      case 'joined':
        return `${n}: both answers are in.`;
      case 'recorded':
        return `${n}: ${l.detail === 'approved' ? 'approved' : 'rejected'}, written down.`;
      case 'failed':
        return `${n} failed: ${l.text ?? ''}`;
      case 'held':
        return `${n} waits.`;
      case 'ended':
        return l.detail === 'held'
          ? 'The run is held until someone answers.'
          : l.detail === 'completed'
            ? 'The run is over.'
            : l.detail === 'cancelled'
              ? 'The run was stopped.'
              : 'The run failed.';
    }
  },
  fields: {
    who: 'Asked by',
    amount: 'Amount',
    what: 'For',
    limit: 'Limit',
    approver: 'Approver',
    budget: 'Budget left',
    seconds: 'After seconds',
    to: 'Remind',
    ledger: 'Ledger',
  },
  stepSettings: 'Step',
  name: 'Name',
  more: 'Look and place',
};

const ar: Words = {
  title: 'الموافقات',
  labels: {
    ...WORKFLOW_LABELS_AR,
    kind: 'مسار موافقة',
    stepTypes: TYPES_AR,
    ports: {
      'route.under': 'دون الحد',
      'route.over': 'فوق الحد',
      'parallel.branches': 'الفروع',
      'approve.decision': 'القرار',
      'check.result': 'النتيجة',
      'join.decision': 'القرار',
      'join.check': 'الميزانية',
      out: 'مخرج',
      in: 'مدخل',
    },
  },
  newStep: TYPES_AR,
  run: 'تشغيل',
  stop: 'إيقاف',
  reset: 'مسح التشغيل',
  problems: 'المشكلات',
  noProblems: 'لا شيء يحتاج إلى إصلاح. يمكن تشغيل المسار.',
  log: 'التشغيل',
  logEmpty: 'اضغط تشغيل لإرسال الطلب عبر المسار.',
  question: (approver, step) => `${step}: هل يوافق ${approver}؟`,
  approve: 'موافقة',
  reject: 'رفض',
  seconds: ms => `${arabicNumber(Math.round(ms / 100) / 10)} ث`,
  line: l => {
    const n = l.name ?? '';
    switch (l.key) {
      case 'start':
        return 'يبدأ التشغيل.';
      case 'refused':
        return 'لا يمكن تشغيل المسار بعد:';
      case 'finding':
        return l.text ?? '';
      case 'requested':
        return `${n}: طلب من ${l.request?.who} بمبلغ ${arabicNumber(l.request?.amount ?? 0)} من أجل ${l.request?.what}.`;
      case 'routed':
        return `${n}: ${l.detail === 'under' ? 'دون الحد' : 'فوق الحد'}.`;
      case 'split':
        return `${n}: بدأت الفروع معًا.`;
      case 'asked':
        return `${n} بانتظار ${l.detail ?? ''}.`;
      case 'answered':
        return `${n}: ${l.detail === 'approved' ? 'تمت الموافقة' : 'رُفض الطلب'}.`;
      case 'checked':
        return `${n}: ${l.detail === 'within' ? 'ضمن الميزانية' : 'يتجاوز الميزانية'}.`;
      case 'reminded':
        return `${n}: أُرسل تذكير إلى ${l.detail ?? ''}.`;
      case 'no-reminder':
        return `${n}: أُجيب الطلب، فلم يُرسل تذكير.`;
      case 'joined':
        return `${n}: وصل الجوابان.`;
      case 'recorded':
        return `${n}: ${l.detail === 'approved' ? 'مقبول' : 'مرفوض'}، وسُجّل.`;
      case 'failed':
        return `تعثر ${n}: ${l.text ?? ''}`;
      case 'held':
        return `${n} بانتظار.`;
      case 'ended':
        return l.detail === 'held'
          ? 'التشغيل متوقف حتى تأتي الإجابة.'
          : l.detail === 'completed'
            ? 'انتهى التشغيل.'
            : l.detail === 'cancelled'
              ? 'أُوقف التشغيل.'
              : 'تعثر التشغيل.';
    }
  },
  fields: {
    who: 'مقدم الطلب',
    amount: 'المبلغ',
    what: 'الغرض',
    limit: 'الحد',
    approver: 'المعتمد',
    budget: 'الميزانية المتبقية',
    seconds: 'بعد ثوانٍ',
    to: 'يذكّر',
    ledger: 'السجل',
  },
  stepSettings: 'الخطوة',
  name: 'الاسم',
  more: 'المظهر والموضع',
};

export const WORDS: Record<Lang, Words> = { en, ar };
