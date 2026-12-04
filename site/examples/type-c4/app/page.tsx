import { Diagram } from '@drawsmith/react';

// [!mark text:12]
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

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={shop} title='Shop containers' colors='system' />
    </div>
  );
}
