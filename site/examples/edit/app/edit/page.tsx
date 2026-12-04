import { OrderEditor } from './order-editor';

export default function EditPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Edit the order flow</h1>
      {/* [!mark page] */}
      <OrderEditor />
    </main>
  );
}
