import { fromMermaid } from '@drawsmith/core/mermaid';
import { ShopEditor } from './shop-editor';

// [!mark text:12] [!note The same text as on the page that shows the diagram.]
const shop = `C4Container
  Person(customer, "Customer", "Orders online")
  System_Boundary(shop, "Shop") {
    Container(web, "Web app", "React", "The storefront")
    Container(api, "Orders API", "Node", "Takes and tracks orders")
    ContainerDb(db, "Orders", "PostgreSQL")
  }
  System_Ext(bank, "Card processor")
  Rel(customer, web, "Orders", "HTTPS")
  Rel(web, api, "Sends orders", "JSON")
  Rel_D(api, db, "Stores orders", "SQL")
  Rel(api, bank, "Takes payment")`;

export default function EditPage() {
  // [!mark read:2] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(shop);
  if (read.status !== 'ok') return <p>This text holds no C4 diagram.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <ShopEditor initialDoc={read.doc} />
    </div>
  );
}
