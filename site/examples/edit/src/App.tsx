import { OrderEditor } from './order-editor';

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!mark app] [!note In place of the diagram from Use a document.] */}
      <OrderEditor />
    </div>
  );
}
