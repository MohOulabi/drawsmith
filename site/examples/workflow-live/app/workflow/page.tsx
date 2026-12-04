import { coerceDoc } from '@drawsmith/core';
import orderFlow from '../../workflow/order-flow.json';
import { WorkflowEditor } from './workflow-editor';

export default function WorkflowPage() {
  // [!note Turns the JSON into a typed diagram, and repairs anything wrong in it.]
  const doc = coerceDoc(orderFlow).doc;
  return (
    <main className='p-6'>
      <WorkflowEditor initialDoc={doc} />
    </main>
  );
}
