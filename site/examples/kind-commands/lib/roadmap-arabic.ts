import type { Labels } from '@drawsmith/react/edit';
import { EDITOR_AR } from '@/components/lineweight/editor/engine-labels-ar';

// [!mark words:30] [!note The same keys as the kind's own words. A key left out here is shown in the kind's own language.]
const ROADMAP_AR = {
  label: 'خريطة الطريق',
  words: {
    stage: 'مرحلة',
    milestone: 'محطة',
    moveStage: 'نقل المرحلة',
    setWeeks: 'تغيير المدة',
    addStage: 'إضافة مرحلة بعدها',
    addMilestone: 'إضافة محطة',
    pinMilestone: 'نقل المحطة',
    link: 'إضافة خط انتظار',
    setStatus: 'تغيير الحالة',
    markDone: 'تعليمها منجزة',
    status: 'الحالة',
    planned: 'مخطط لها',
    doing: 'قيد العمل',
    done: 'منجزة',
    weeks: 'الأسابيع: {weeks}',
    length: 'المدة بالأسابيع',
    plus: 'إضافة مرحلة في النهاية',
    before: 'قبل {name}',
    after: 'بعد {name}',
    dueAt: 'موعدها نهاية {name}',
    later: 'لا تنتظر المرحلة إلا مرحلة قبلها.',
    onlyStages: 'الخطوط تصل بين المراحل لا المحطات.',
    runs: 'مدتها بالأسابيع {weeks}، من {first} إلى {last}.',
    keysHelp:
      'خريطة الطريق. يضيف Enter مرحلة بعد المحددة، ويضيف Shift مع Enter محطة، وتنقل الأسهم المرحلة.',
  },
};

// [!mark labels:4] [!note The editor's own words in Arabic, with the roadmap's laid in under its name.]
export const LABELS_AR: Labels = {
  ...EDITOR_AR,
  kinds: { ...EDITOR_AR.kinds, 'custom:roadmap': ROADMAP_AR },
};
