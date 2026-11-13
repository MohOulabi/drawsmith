import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import type { Lang } from '../copy';

/* The page's diagram: an order's way from the storefront to fulfilment, or
   to recovery when it is not paid, in three frames. The Arabic one reads
   from the right. */
const SOURCE: Record<Lang, string> = {
  en: `flowchart LR
  subgraph storefront [Storefront]
    cart[Cart] --> checkout[Checkout]
  end
  checkout --> paid{Paid?}
  subgraph fulfilment [Fulfilment]
    pick[Pick and pack] --> ship[Ship]
  end
  subgraph recovery [Recovery]
    release[Release stock] --> email[Email buyer]
  end
  paid -->|yes| pick
  paid -->|no| release
`,
  ar: `flowchart RL
  subgraph storefront [واجهة المتجر]
    cart[السلة] --> checkout[الدفع]
  end
  checkout --> paid{تم الدفع؟}
  subgraph fulfilment [التجهيز]
    pick[التجميع والتغليف] --> ship[الشحن]
  end
  subgraph recovery [الاسترداد]
    release[إلغاء الحجز] --> email[إبلاغ العميل]
  end
  paid -->|نعم| pick
  paid -->|لا| release
`,
};

/** The sample as a document, with the dot grid on at 20 units. */
export function sampleDoc(lang: Lang): DiagramDoc {
  const read = fromMermaid(SOURCE[lang]);
  if (read.status !== 'ok') throw new Error('the sample did not read');
  return {
    ...read.doc,
    meta: {
      ...read.doc.meta,
      editor: { grid: 'dots', gridSize: 20 },
    },
  };
}

/** The 2,000 services of the stress corpus, with no positions, so the
 *  editor lays them out when they load. */
export async function largeDoc(): Promise<DiagramDoc> {
  const text = (await import('../../../../corpus/stress/services-2000.mmd?raw'))
    .default;
  const read = fromMermaid(text);
  if (read.status !== 'ok') throw new Error('the large sample did not read');
  return read.doc;
}
