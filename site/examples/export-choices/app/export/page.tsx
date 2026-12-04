import { coerceDoc } from '@drawsmith/core';
import orderFlow from '../order-flow.json';
import { PictureEditor } from './picture-editor';

export default function ExportPage() {
  const doc = coerceDoc(orderFlow).doc;
  return (
    <main className='p-6'>
      <PictureEditor initialDoc={doc} />
    </main>
  );
}
