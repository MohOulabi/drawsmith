import { OrderEditor } from './order-editor';

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!note The App from Let people edit it, unchanged.] */}
      <OrderEditor />
    </div>
  );
}
