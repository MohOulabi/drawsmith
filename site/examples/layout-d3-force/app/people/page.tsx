import { People } from './people';

export default function PeoplePage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Who knows whom</h1>
      <People />
    </main>
  );
}
