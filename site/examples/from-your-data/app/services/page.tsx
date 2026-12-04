import { Diagram } from '@drawsmith/react';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { getPositions, getServices } from '../../lib/services-api';
import { servicesToDiagram } from '../../lib/to-diagram';

export default function ServicesPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Our services</h1>
      <Suspense fallback={<p>Loading the services…</p>}>
        <ServiceMaps />
      </Suspense>
    </main>
  );
}

async function ServiceMaps() {
  // [!mark read:3] [!note Reads your API on every visit, not once when the app is built.]
  await connection();
  const rows = await getServices();
  const positions = await getPositions();
  return (
    <>
      <h2 className='mt-6 mb-2 font-semibold'>Laid out for you</h2>
      {/* [!mark fresh:5] */}
      <Diagram
        doc={servicesToDiagram(rows)}
        title='Our services'
        colors='system'
      />
      <h2 className='mt-6 mb-2 font-semibold'>Where you placed them</h2>
      {/* [!mark kept:5] */}
      <Diagram
        doc={servicesToDiagram(rows, positions)}
        title='Our services, as placed'
        colors='system'
      />
    </>
  );
}
