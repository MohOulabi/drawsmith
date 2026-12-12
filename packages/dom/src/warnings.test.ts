import { expectTypeOf, it } from 'vitest';

import type { ClipboardWarning } from './clipboard';
import type { StreamWarning } from './stream/stream';

/* A writing's warnings and a paste's share the base every reader's and
   writer's warnings have, so a host filters them by severity alone. */

interface Base {
  code: string;
  severity: 'warning' | 'info';
  message: string;
}

it('every warning a writing or a paste gives has code, severity and message', () => {
  expectTypeOf<StreamWarning>().toMatchTypeOf<Base>();
  expectTypeOf<ClipboardWarning>().toMatchTypeOf<Base>();
});
