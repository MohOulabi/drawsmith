import { Diagram } from '@drawsmith/react';
import { ORDER_FLOW } from './order-flow';
import { PdfButton } from './pdf-button';

export default function App() {
  return (
    <main className='flex flex-col gap-3 p-6'>
      <Diagram source={ORDER_FLOW} title='Order flow' />
      {/* [!mark button] */}
      <PdfButton />
    </main>
  );
}
