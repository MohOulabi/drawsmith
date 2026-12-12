import type { Exporter } from '@/components/lineweight/editor/export-dialog';

// [!mark exporter:23]
export const nodeListExporter: Exporter = {
  id: 'node-list',
  label: 'Stage list',
  extension: 'csv',
  type: 'text/csv',
  grade: 'own', // [!note A format of yours, not a picture of the diagram, so the dialog lists nothing as lost.]
  // [!mark input:12] [!note Each input is a row of the dialog, shown while this format is chosen.]
  inputs: [
    {
      type: 'choice',
      id: 'separator',
      label: 'Separator',
      choices: [
        { value: ',', label: 'Comma' },
        { value: '\t', label: 'Tab' },
      ],
      initial: ',',
    },
  ],
  // [!note The diagram, or the selected part of it, with the values of the inputs.]
  create: ({ doc, inputs }) =>
    doc.nodes
      .map(node => [node.id, node.label ?? ''].join(String(inputs.separator)))
      .join('\n'),
};
