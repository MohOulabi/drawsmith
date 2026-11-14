import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { Diagram } from '@drawsmith/react';

export function Refunds({ reply }: { reply: string }) {
  return <Diagram source={reply} />;
}
