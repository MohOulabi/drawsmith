import { Suspense, use } from 'react';
import { ServiceMaps } from './service-maps';
import { getPositions, getServices } from './services-api';

// [!mark read:2] [!note Asked once, when the app loads. A promise made inside the component would be asked again on every render.]
const servicesRead = Promise.all([getServices(), getPositions()]);

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <h1>Our services</h1>
      {/* [!mark wait:3] */}
      <Suspense fallback={<p>Loading the services…</p>}>
        <Services />
      </Suspense>
    </div>
  );
}

function Services() {
  // [!mark use] [!note use waits for the promise. Until it settles, Suspense shows its fallback.]
  const [rows, positions] = use(servicesRead);
  return <ServiceMaps rows={rows} positions={positions} />;
}
