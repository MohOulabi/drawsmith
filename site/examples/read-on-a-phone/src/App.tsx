import { ReleaseFlow } from './release-flow';

export default function App() {
  return (
    <main
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 16 }}
    >
      <h1>Release flow</h1>
      {/* [!mark page] */}
      <ReleaseFlow />
    </main>
  );
}
