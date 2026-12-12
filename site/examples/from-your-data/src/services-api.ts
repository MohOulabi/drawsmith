// Stands in for your own API. It gives back rows as a database would. In
// your app each function asks your API, such as
// fetch('/api/services').then(response => response.json()).

export interface ServiceRow {
  id: string;
  name: string;
  team: 'web' | 'payments' | 'data';
  dependsOn: string[];
}

export async function getServices(): Promise<ServiceRow[]> {
  return [
    { id: 'web', name: 'Web app', team: 'web', dependsOn: ['api'] },
    {
      id: 'api',
      name: 'Public API',
      team: 'web',
      dependsOn: ['orders', 'auth'],
    },
    { id: 'auth', name: 'Sign in', team: 'web', dependsOn: ['users-db'] },
    {
      id: 'orders',
      name: 'Orders',
      team: 'payments',
      dependsOn: ['payments', 'orders-db'],
    },
    {
      id: 'payments',
      name: 'Payments',
      team: 'payments',
      dependsOn: ['ledger'],
    },
    { id: 'ledger', name: 'Ledger', team: 'data', dependsOn: [] },
    { id: 'orders-db', name: 'Orders DB', team: 'data', dependsOn: [] },
    { id: 'users-db', name: 'Users DB', team: 'data', dependsOn: [] },
  ];
}

// [!mark positions:13] [!note Saved earlier, from an editor or from a first layout. Ledger has no place yet.]
export async function getPositions(): Promise<
  Record<string, { x: number; y: number }>
> {
  return {
    web: { x: 0, y: 120 },
    api: { x: 200, y: 120 },
    auth: { x: 400, y: 40 },
    orders: { x: 400, y: 200 },
    payments: { x: 600, y: 200 },
    'orders-db': { x: 600, y: 300 },
    'users-db': { x: 600, y: 40 },
  };
}
