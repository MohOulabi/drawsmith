import { Diagram } from '@drawsmith/react';
import doc from './order.json';

export function Order() {
  return <Diagram doc={doc} title='Order' colors='system' />;
}
