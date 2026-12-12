import type { DiagramFile } from '@drawsmith/core/file';

// [!mark file:29] [!note Two pages, each a whole document. The Pay node links to the second page.]
export const SHOP_PAGES: DiagramFile = {
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: {
        version: 1,
        nodes: [
          { id: 'cart', label: 'Cart' },
          { id: 'pay', label: 'Pay', link: '#page=payment' }, // [!note A link to another page. In the PDF it jumps there.]
        ],
        edges: [{ id: 'go', from: 'cart', to: 'pay' }],
      },
    },
    {
      id: 'payment',
      name: 'Payment',
      doc: {
        version: 1,
        nodes: [
          { id: 'card', label: 'Card' },
          { id: 'done', label: 'Paid', link: '#page=overview' },
        ],
        edges: [{ id: 'ok', from: 'card', to: 'done' }],
      },
    },
  ],
};
