import { createFileRoute } from '@tanstack/react-router';
import { OrderEditor } from '../order-editor';

// [!mark route] [!note The file's name gives the address, /edit.]
export const Route = createFileRoute('/edit')({ component: EditPage });

function EditPage() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <OrderEditor />
    </div>
  );
}
