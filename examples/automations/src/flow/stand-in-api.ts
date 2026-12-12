// The services the workflows call, stood in by plain functions: each route
// answers what a real one would, so a run passes believable data along.
// Nothing leaves the page.

/** What a stand-in call answers. */
export interface ApiAnswer {
  status: number;
  body: Record<string, unknown>;
}

/** A path read out of a record, as `order.total` reads `{ order: { total } }`. */
export function readPath(record: unknown, path: string): unknown {
  let at: unknown = record;
  for (const key of path.split('.')) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string, unknown>)[key.trim()];
  }
  return at;
}

/** A template with each `{{path}}` filled from `record`. */
export function fill(template: string, record: unknown): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path: string) => {
    const value = readPath(record, path);
    return value === undefined ? `{{${path}}}` : String(value);
  });
}

/** Answers `method url` as the service behind it would. */
export function callApi(
  method: string,
  url: string,
  record: unknown
): ApiAnswer {
  const path = fill(url, record);
  if (method === 'GET' && /^\/v1\/orders\/[\w-]+$/.test(path)) {
    const id = path.split('/').at(-1);
    return {
      status: 200,
      body: {
        order: {
          id,
          total: 1840,
          currency: 'EUR',
          items: 3,
          customer: { id: 'cus_41823', tier: 'gold' },
        },
      },
    };
  }
  if (method === 'POST' && path === '/v1/payments/capture')
    return {
      status: 201,
      body: {
        payment: {
          id: 'pay_8Z31',
          order: readPath(record, 'order.id') ?? null,
          amount: readPath(record, 'order.total') ?? null,
          status: 'captured',
        },
      },
    };
  if (method === 'POST' && path === '/v1/charges/retry')
    return {
      status: 200,
      body: {
        charge: {
          invoice: readPath(record, 'invoice.id') ?? null,
          status: 'declined',
          code: 'card_expired',
        },
      },
    };
  if (method === 'POST' && /^\/v1\/subscriptions\/[\w-]+\/pause$/.test(path))
    return {
      status: 200,
      body: {
        subscription: { id: path.split('/')[3], status: 'paused' },
      },
    };
  if (method === 'GET' && path.startsWith('/v1/reports/sales'))
    return {
      status: 200,
      body: {
        sales: {
          week: '2026-W50',
          regions: [
            { region: 'North', orders: 412, revenue: 38210 },
            { region: 'South', orders: 287, revenue: 24980 },
            { region: 'West', orders: 351, revenue: 31455 },
          ],
        },
      },
    };
  return { status: 404, body: { error: `No route for ${method} ${path}` } };
}
