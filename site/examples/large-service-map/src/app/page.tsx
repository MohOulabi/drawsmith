import { connection } from 'next/server';
import { Suspense } from 'react';
import { getServiceMap } from '../lib/service-map';
import { ServiceMap } from '../service-map';

export default function Home() {
  return (
    <main
      style={{ width: '100%', maxWidth: 1024, margin: '0 auto', padding: 32 }}
    >
      <Suspense fallback={<p>Loading the map…</p>}>
        <SavedMap />
      </Suspense>
    </main>
  );
}

// [!mark load:5] [!note Reads the map on your server on every visit, and hands the document to the client file.]
async function SavedMap() {
  await connection();
  const doc = await getServiceMap();
  return <ServiceMap doc={doc} />;
}
