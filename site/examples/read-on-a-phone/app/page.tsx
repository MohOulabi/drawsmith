import { ReleaseFlow } from './release-flow';

export default function Home() {
  return (
    <main className='mx-auto w-full max-w-3xl p-4'>
      <h1 className='mb-4 text-2xl font-semibold'>Release flow</h1>
      {/* [!mark page] */}
      <ReleaseFlow />
    </main>
  );
}
