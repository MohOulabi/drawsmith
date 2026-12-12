import { OrderFlow } from './order-flow';

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!mark app] [!note App only places the diagram. The diagram and its click handlers are in order-flow.tsx.] */}
      <OrderFlow />
    </div>
  );
}
