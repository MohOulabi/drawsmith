// The step types' words in Arabic: every refusal and every finding. A
// page gives its own types' and ports' names beside them.

import type { WorkflowLabels } from '@drawsmith/workflow';

export const WORKFLOW_LABELS_AR: WorkflowLabels = {
  refusals: {
    itself: () => 'لا تتصل خطوة بنفسها.',
    'into-start': a => `يبدأ سير العمل من ${a.to}، فلا يدخلها خط.`,
    'out-of-final': a => `${a.from} خطوة أخيرة، فلا يخرج منها خط.`,
    direction: () => 'يمتد الخط من مخرج إلى مدخل.',
    type: a => `لا يقبل «${a.toPort}» في ${a.to} ما يعطيه «${a.fromPort}».`,
    full: a =>
      a.full === 'to'
        ? `لا يتسع «${a.toPort}» في ${a.to} لخط آخر.`
        : `لا يتسع «${a.fromPort}» في ${a.from} لخط آخر.`,
    loop: () => 'سيغلق هذا الخط حلقة.',
  },
  findings: {
    'no-start': () => 'لا بداية لسير العمل، أي خطوة لا يدخلها خط.',
    unreachable: a => `لا شيء يصل إلى ${a.step}.`,
    'port-unconnected': a => `${a.step}: لا خط عند «${a.port}».`,
  },
  stepTypes: {},
  ports: {},
};
