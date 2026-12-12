import { createTheme } from '@drawsmith/core/theme';
import { RUN_MARKS } from '@drawsmith/workflow/run';
import { LINEWEIGHT_THEME } from '@/components/lineweight/lib/lineweight-theme';

// [!mark marks:13] [!note RUN_MARKS gives each state a line weight or a dash. The colours are yours.]
export const WORKFLOW_THEME = createTheme(
  {
    marks: {
      running: { ...RUN_MARKS.running, color: 'indigo' },
      done: { ...RUN_MARKS.done, color: 'teal' },
      held: { ...RUN_MARKS.held, color: 'amber' },
      failed: { ...RUN_MARKS.failed, color: 'rose' },
      flowing: { ...RUN_MARKS.flowing, color: 'indigo' },
      passed: { ...RUN_MARKS.passed, color: 'teal' },
    },
  },
  LINEWEIGHT_THEME // [!note The editor's own theme, so everything else looks as it did.]
);
