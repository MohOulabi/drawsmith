import { OrderFlow } from './order-flow';

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!mark app] [!note In place of the Diagram from Show a diagram.] */}
      <OrderFlow />
    </div>
  );
}
