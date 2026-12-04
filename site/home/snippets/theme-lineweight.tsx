import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { LINEWEIGHT_THEME } from '@/components/lineweight/lib/lineweight-theme';

export function Drawn({ doc }: { doc: DiagramDoc }) {
  return <Diagram doc={doc} theme={LINEWEIGHT_THEME} colors='light' />;
}
