'use client';

import { DEFAULT_TEMPLATES_AR } from '@/components/editor/default-templates';
import { Editor } from '@/components/editor/editor';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';

// The ready-made editor in Arabic, reading from the right: the engine's
// words (`labels`), the interface's words (`editorLabels`), the templates
// in Arabic and the direction. Menus, arrow keys and columns follow `dir`.
const doc = {
  version: 1,
  kind: 'flowchart',
  direction: 'RL',
  nodes: [
    { id: 'order', label: 'طلب جديد', shape: 'stadium' },
    { id: 'check', label: 'هل المخزون متوفر؟', shape: 'diamond' },
    { id: 'ship', label: 'شحن الطلب' },
    { id: 'wait', label: 'انتظار المخزون' },
  ],
  edges: [
    { id: 'a', from: 'order', to: 'check' },
    { id: 'b', from: 'check', to: 'ship', label: 'نعم' },
    { id: 'c', from: 'check', to: 'wait', label: 'لا' },
  ],
};

export function EditorArabic() {
  return (
    <div lang='ar' style={{ height: 520 }}>
      <Editor
        defaultDoc={doc}
        dir='rtl'
        labels={EDITOR_AR}
        editorLabels={EDITOR_LABELS_AR}
        templates={DEFAULT_TEMPLATES_AR}
        minimap={false}
      />
    </div>
  );
}
