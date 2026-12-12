import { Suspense, use } from 'react';
import { getServiceMap } from './lib/service-map';
import { ServiceMap } from './service-map';

// [!mark load] [!note Asked once, when the app loads, and never again on a render.]
const mapRead = getServiceMap();

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 1024, margin: '0 auto', padding: 32 }}
    >
      <Suspense fallback={<p>Loading the map…</p>}>
        <SavedMap />
      </Suspense>
    </div>
  );
}

function SavedMap() {
  // [!mark use] [!note use waits for the map. Until it arrives, Suspense shows its fallback.]
  return <ServiceMap doc={use(mapRead)} />;
}
