import { DEFAULT_TEMPLATES } from '@/components/lineweight/editor/default-templates';
import type { EditorTemplate } from '@/components/lineweight/editor/template-dialog';

// [!mark templates:22] [!note Positions may be left out. A template is laid out when it is used.]
export const TEMPLATES: readonly EditorTemplate[] = [
  {
    id: 'review',
    name: 'Review',
    description: 'Draft, review, then publish or go back.',
    doc: {
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'draft', label: 'Draft', shape: 'stadium' },
        { id: 'review', label: 'Reviewed?', shape: 'diamond' },
        { id: 'publish', label: 'Publish', shape: 'stadium' },
      ],
      edges: [
        { id: 'a', from: 'draft', to: 'review' },
        { id: 'b', from: 'review', to: 'publish', label: 'yes' },
        { id: 'c', from: 'review', to: 'draft', label: 'no' },
      ],
    },
  },
  ...DEFAULT_TEMPLATES, // [!note Your own first, then the default list. Leave this line out to offer only yours.]
];
