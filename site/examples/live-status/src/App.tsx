import { DeployStatus } from './deploy-status';

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <DeployStatus />
    </div>
  );
}
