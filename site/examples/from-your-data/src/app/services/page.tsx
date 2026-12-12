import { connection } from 'next/server';
import { Suspense } from 'react';
import { ServiceMaps } from '../../service-maps';
import { getPositions, getServices } from '../../services-api';

export default function ServicesPage() {
  return (
    <main
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <h1>Our services</h1>
      <Suspense fallback={<p>Loading the services…</p>}>
        <ServicesOnTheServer />
      </Suspense>
    </main>
  );
}

// [!mark server:5] [!note An async Server Component. It reads your API on your server, so the rows never pass through the browser.]
async function ServicesOnTheServer() {
  // [!mark connection] [!note Reads your API on every visit, not once when the app is built.]
  await connection();
  const [rows, positions] = await Promise.all([getServices(), getPositions()]);
  return <ServiceMaps rows={rows} positions={positions} />;
}
