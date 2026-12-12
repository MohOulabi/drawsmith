import { expectTypeOf, it } from 'vitest';

import type { DiagramPdfWarning, PdfWarning } from './pdf';
import type { PngWarning } from './png/fonts';

/* What PNG and PDF say has the base every reader's and writer's warnings
   have, so a host filters them by severity alone. */

interface Base {
  code: string;
  severity: 'warning' | 'info';
  message: string;
}

it('every warning PNG and PDF give has code, severity and message', () => {
  expectTypeOf<PngWarning>().toMatchTypeOf<Base>();
  expectTypeOf<PdfWarning>().toMatchTypeOf<Base>();
  expectTypeOf<DiagramPdfWarning>().toMatchTypeOf<Base>();
});
