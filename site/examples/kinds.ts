/** One small diagram of each kind, as Mermaid text. */
export const KINDS: readonly { name: string; source: string }[] = [
  {
    name: 'Sequence',
    source: `sequenceDiagram
  actor Ana
  participant App
  participant Auth as Sign-in service
  Ana->>App: Opens the app
  App->>Auth: Is this session valid?
  Auth-->>App: No, ask for a code
  App->>Ana: Enter the code we sent
  Ana->>App: Types the code
  App->>Auth: Check the code
  Auth-->>App: Signed in`,
  },
  {
    name: 'Class',
    source: `classDiagram
  class Customer {
    +String name
    +String email
    +placeOrder() Order
  }
  class Order {
    +Date placed
    +total() Money
  }
  class LineItem {
    +int quantity
    +Money price
  }
  class Product {
    +String title
    +Money price
  }
  Customer "1" --> "*" Order : places
  Order "1" *-- "*" LineItem : holds
  LineItem --> "1" Product`,
  },
  {
    name: 'Database',
    source: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE_ITEM : holds
  PRODUCT ||--o{ LINE_ITEM : "is in"
  CUSTOMER {
    int id PK
    string name
    string email
  }
  ORDER {
    int id PK
    int customer_id FK
    date placed
  }
  LINE_ITEM {
    int order_id FK
    int product_id FK
    int quantity
  }
  PRODUCT {
    int id PK
    string title
    decimal price
  }`,
  },
  {
    name: 'State',
    source: `stateDiagram-v2
  [*] --> Placed
  Placed --> Paid: Payment taken
  Placed --> Cancelled: Customer cancels
  Paid --> Packed
  Packed --> Shipped
  Shipped --> Delivered
  Delivered --> [*]
  Cancelled --> [*]`,
  },
  {
    name: 'Mind map',
    source: `mindmap
  root((Open the shop))
    Products
      Photos
      Prices
    Payments
      Cards
      Invoices
    Delivery
      Couriers
      Returns`,
  },
  {
    name: 'Architecture',
    source: `architecture-beta
  group shop(cloud)[Shop]
  service web(internet)[Web shop] in shop
  service api(server)[Orders API] in shop
  service db(database)[Orders] in shop
  service photos(disk)[Product photos] in shop
  service mail(server)[Email queue] in shop
  web:R --> L:api
  api:B --> T:db
  api:R --> L:mail
  web:B --> T:photos`,
  },
];
