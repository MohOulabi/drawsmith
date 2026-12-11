import { Services } from './services';

export default function Home() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Checkout services</h1>
      <Services />
    </main>
  );
}
