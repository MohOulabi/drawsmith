/*
 * The platform as data: who owns what, where it runs, and who calls whom.
 * This is the shape a service catalogue or a tracing backend gives you.
 * Nothing here knows about diagrams; `src/map/document.ts` turns it into
 * one.
 */

/** What a box on the map stands for. */
export type ServiceKind = 'service' | 'store' | 'queue';

/** Where a service sits in the request path. */
export type Zone = 'edge' | 'core' | 'async' | 'data';

export interface Team {
  id: string;
  name: string;
  /** The person on call this week. */
  onCall: string;
}

export interface Service {
  id: string;
  name: string;
  team: string;
  zone: Zone;
  kind: ServiceKind;
  /** An icon name from `@drawsmith/icons`. */
  icon: string;
  /** What it runs on, said in a few words. */
  runtime: string;
  /** 1 is customer facing and pages at night; 3 can wait for morning. */
  tier: 1 | 2 | 3;
  /** Typical latency at the median, in milliseconds, for the stand-in
   *  feed to wander around. */
  p50: number;
}

/** A call from one service to another, or a write to a store or a queue,
 *  with its usual traffic in requests a second. */
export interface Call {
  from: string;
  to: string;
  rps: number;
}

export const ZONES: readonly { id: Zone; name: string }[] = [
  { id: 'edge', name: 'Edge' },
  { id: 'core', name: 'Core services' },
  { id: 'async', name: 'Streams and workers' },
  { id: 'data', name: 'Storage' },
];

export const TEAMS: readonly Team[] = [
  { id: 'edge', name: 'Gateway', onCall: 'Noor Haddad' },
  { id: 'commerce', name: 'Commerce', onCall: 'Lena Okafor' },
  { id: 'payments', name: 'Payments', onCall: 'Omar Siddiqui' },
  { id: 'fulfilment', name: 'Fulfilment', onCall: 'Priya Raman' },
  { id: 'growth', name: 'Growth', onCall: 'Jonas Weber' },
  { id: 'data', name: 'Data platform', onCall: 'Mei Tanaka' },
];

function svc(
  id: string,
  name: string,
  team: string,
  zone: Zone,
  icon: string,
  runtime: string,
  tier: 1 | 2 | 3,
  p50: number
): Service {
  return { id, name, team, zone, kind: 'service', icon, runtime, tier, p50 };
}

function store(
  id: string,
  name: string,
  team: string,
  runtime: string,
  p50: number
): Service {
  return {
    id,
    name,
    team,
    zone: 'data',
    kind: 'store',
    icon: 'database',
    runtime,
    tier: 1,
    p50,
  };
}

function queue(id: string, name: string, team: string): Service {
  return {
    id,
    name,
    team,
    zone: 'async',
    kind: 'queue',
    icon: 'queue',
    runtime: 'Kafka topic',
    tier: 2,
    p50: 4,
  };
}

export const SERVICES: readonly Service[] = [
  // Edge and identity
  svc(
    'web-gateway',
    'Web gateway',
    'edge',
    'edge',
    'loadbalancer',
    'Envoy',
    1,
    6
  ),
  svc('mobile-bff', 'Mobile BFF', 'edge', 'edge', 'mobile', 'Node 22', 1, 18),
  svc('public-api', 'Public API', 'edge', 'edge', 'api', 'Go 1.24', 1, 14),
  svc(
    'rate-limiter',
    'Rate limiter',
    'edge',
    'edge',
    'filter',
    'Go 1.24',
    1,
    2
  ),
  svc('auth', 'Auth', 'edge', 'core', 'key', 'Go 1.24', 1, 9),
  svc('sessions', 'Sessions', 'edge', 'core', 'lock', 'Go 1.24', 1, 4),
  store('session-cache', 'Session cache', 'edge', 'Redis 7', 1),
  store('users-db', 'Users DB', 'edge', 'Postgres 16', 3),
  // Commerce
  svc('catalog', 'Catalog', 'commerce', 'core', 'package', 'Kotlin', 1, 22),
  svc('search', 'Search', 'commerce', 'core', 'search', 'Kotlin', 1, 38),
  svc('pricing', 'Pricing', 'commerce', 'core', 'chart', 'Kotlin', 1, 12),
  svc('cart', 'Cart', 'commerce', 'core', 'cart', 'Node 22', 1, 16),
  svc('checkout', 'Checkout', 'commerce', 'core', 'card', 'Node 22', 1, 64),
  svc('reviews', 'Reviews', 'commerce', 'core', 'chat', 'Python 3.13', 3, 30),
  svc(
    'recommendations',
    'Recommendations',
    'commerce',
    'core',
    'bulb',
    'Python 3.13',
    2,
    45
  ),
  store('catalog-db', 'Catalog DB', 'commerce', 'Postgres 16', 4),
  store('search-index', 'Search index', 'commerce', 'OpenSearch', 11),
  store('cart-cache', 'Cart cache', 'commerce', 'Redis 7', 1),
  // Payments
  svc('payments', 'Payments API', 'payments', 'core', 'card', 'Java 21', 1, 48),
  svc('fraud', 'Fraud scoring', 'payments', 'core', 'shield', 'Java 21', 1, 26),
  svc('ledger', 'Ledger', 'payments', 'core', 'file', 'Java 21', 1, 15),
  svc(
    'psp-adapter',
    'Card network',
    'payments',
    'edge',
    'globe',
    'Java 21',
    1,
    180
  ),
  svc('payouts', 'Payouts', 'payments', 'async', 'building', 'Java 21', 2, 90),
  store('ledger-db', 'Ledger DB', 'payments', 'Postgres 16', 5),
  queue('payment-events', 'payment-events', 'payments'),
  // Fulfilment
  svc('orders', 'Orders', 'fulfilment', 'core', 'file', 'Go 1.24', 1, 20),
  svc(
    'inventory',
    'Inventory',
    'fulfilment',
    'core',
    'storage',
    'Go 1.24',
    1,
    11
  ),
  svc(
    'shipping',
    'Shipping',
    'fulfilment',
    'async',
    'rocket',
    'Go 1.24',
    2,
    35
  ),
  svc(
    'warehouse-sync',
    'Warehouse sync',
    'fulfilment',
    'async',
    'sync',
    'Go 1.24',
    2,
    120
  ),
  svc('returns', 'Returns', 'fulfilment', 'core', 'branch', 'Go 1.24', 3, 28),
  svc(
    'carrier-gateway',
    'Carrier gateway',
    'fulfilment',
    'edge',
    'router',
    'Go 1.24',
    2,
    240
  ),
  store('orders-db', 'Orders DB', 'fulfilment', 'Postgres 16', 4),
  queue('order-events', 'order-events', 'fulfilment'),
  // Growth
  svc(
    'notifications',
    'Notifications',
    'growth',
    'core',
    'bell',
    'Elixir',
    2,
    9
  ),
  svc('email', 'Email sender', 'growth', 'async', 'mail', 'Elixir', 2, 140),
  svc('push', 'Push sender', 'growth', 'async', 'broadcast', 'Elixir', 2, 85),
  svc('loyalty', 'Loyalty', 'growth', 'core', 'badge', 'Ruby 3.4', 3, 33),
  svc(
    'campaigns',
    'Campaigns',
    'growth',
    'core',
    'calendar',
    'Ruby 3.4',
    3,
    40
  ),
  svc('experiments', 'Experiments', 'growth', 'core', 'bolt', 'Go 1.24', 2, 3),
  queue('notify-queue', 'notify-jobs', 'growth'),
  // Data platform
  svc('events-ingest', 'Event ingest', 'data', 'edge', 'cloud', 'Rust', 2, 3),
  svc(
    'stream-processor',
    'Stream processor',
    'data',
    'async',
    'cpu',
    'Flink',
    2,
    60
  ),
  svc(
    'ml-scoring',
    'Model serving',
    'data',
    'core',
    'robot',
    'Python 3.13',
    1,
    21
  ),
  svc('reporting', 'Reporting', 'data', 'core', 'chart', 'Python 3.13', 3, 350),
  queue('clickstream', 'clickstream', 'data'),
  store('warehouse', 'Warehouse', 'data', 'Columnar store', 900),
  store('feature-store', 'Feature store', 'data', 'Redis 7', 2),
];

export const CALLS: readonly Call[] = [
  { from: 'web-gateway', to: 'rate-limiter', rps: 4200 },
  { from: 'web-gateway', to: 'auth', rps: 1800 },
  { from: 'web-gateway', to: 'catalog', rps: 2600 },
  { from: 'web-gateway', to: 'search', rps: 1900 },
  { from: 'web-gateway', to: 'cart', rps: 900 },
  { from: 'web-gateway', to: 'checkout', rps: 260 },
  { from: 'web-gateway', to: 'recommendations', rps: 700 },
  { from: 'web-gateway', to: 'reviews', rps: 300 },
  { from: 'web-gateway', to: 'events-ingest', rps: 3800 },
  { from: 'mobile-bff', to: 'auth', rps: 1100 },
  { from: 'mobile-bff', to: 'catalog', rps: 1500 },
  { from: 'mobile-bff', to: 'cart', rps: 600 },
  { from: 'mobile-bff', to: 'checkout', rps: 180 },
  { from: 'mobile-bff', to: 'loyalty', rps: 220 },
  { from: 'mobile-bff', to: 'events-ingest', rps: 1900 },
  { from: 'public-api', to: 'rate-limiter', rps: 800 },
  { from: 'public-api', to: 'auth', rps: 640 },
  { from: 'public-api', to: 'orders', rps: 210 },
  { from: 'public-api', to: 'catalog', rps: 380 },
  { from: 'rate-limiter', to: 'session-cache', rps: 4900 },
  { from: 'auth', to: 'sessions', rps: 2900 },
  { from: 'auth', to: 'users-db', rps: 900 },
  { from: 'sessions', to: 'session-cache', rps: 3100 },
  { from: 'catalog', to: 'catalog-db', rps: 3200 },
  { from: 'catalog', to: 'pricing', rps: 2100 },
  { from: 'search', to: 'search-index', rps: 2400 },
  { from: 'search', to: 'catalog', rps: 400 },
  { from: 'pricing', to: 'experiments', rps: 600 },
  { from: 'pricing', to: 'catalog-db', rps: 900 },
  { from: 'cart', to: 'cart-cache', rps: 1500 },
  { from: 'cart', to: 'pricing', rps: 1100 },
  { from: 'cart', to: 'inventory', rps: 700 },
  { from: 'checkout', to: 'cart', rps: 260 },
  { from: 'checkout', to: 'payments', rps: 240 },
  { from: 'checkout', to: 'fraud', rps: 240 },
  { from: 'checkout', to: 'orders', rps: 230 },
  { from: 'checkout', to: 'loyalty', rps: 120 },
  { from: 'reviews', to: 'catalog-db', rps: 260 },
  { from: 'recommendations', to: 'feature-store', rps: 700 },
  { from: 'recommendations', to: 'ml-scoring', rps: 690 },
  { from: 'payments', to: 'psp-adapter', rps: 230 },
  { from: 'payments', to: 'ledger', rps: 470 },
  { from: 'payments', to: 'payment-events', rps: 470 },
  { from: 'fraud', to: 'ml-scoring', rps: 240 },
  { from: 'fraud', to: 'feature-store', rps: 240 },
  { from: 'ledger', to: 'ledger-db', rps: 900 },
  { from: 'payment-events', to: 'payouts', rps: 40 },
  { from: 'payment-events', to: 'notifications', rps: 60 },
  { from: 'payouts', to: 'ledger', rps: 30 },
  { from: 'payouts', to: 'psp-adapter', rps: 12 },
  { from: 'orders', to: 'orders-db', rps: 600 },
  { from: 'orders', to: 'order-events', rps: 230 },
  { from: 'orders', to: 'inventory', rps: 230 },
  { from: 'inventory', to: 'orders-db', rps: 300 },
  { from: 'order-events', to: 'shipping', rps: 220 },
  { from: 'order-events', to: 'notifications', rps: 220 },
  { from: 'order-events', to: 'warehouse-sync', rps: 210 },
  { from: 'order-events', to: 'stream-processor', rps: 230 },
  { from: 'warehouse-sync', to: 'inventory', rps: 80 },
  { from: 'shipping', to: 'carrier-gateway', rps: 200 },
  { from: 'returns', to: 'orders', rps: 20 },
  { from: 'returns', to: 'payments', rps: 15 },
  { from: 'notifications', to: 'notify-queue', rps: 400 },
  { from: 'notify-queue', to: 'email', rps: 260 },
  { from: 'notify-queue', to: 'push', rps: 140 },
  { from: 'campaigns', to: 'notify-queue', rps: 90 },
  { from: 'campaigns', to: 'experiments', rps: 30 },
  { from: 'loyalty', to: 'ledger', rps: 120 },
  { from: 'loyalty', to: 'notifications', rps: 40 },
  { from: 'events-ingest', to: 'clickstream', rps: 5200 },
  { from: 'clickstream', to: 'stream-processor', rps: 5200 },
  { from: 'stream-processor', to: 'warehouse', rps: 5100 },
  { from: 'stream-processor', to: 'feature-store', rps: 900 },
  { from: 'ml-scoring', to: 'feature-store', rps: 930 },
  { from: 'reporting', to: 'warehouse', rps: 40 },
];

const BY_ID = new Map(SERVICES.map(s => [s.id, s]));
const TEAM_BY_ID = new Map(TEAMS.map(t => [t.id, t]));

export function serviceById(id: string): Service | undefined {
  return BY_ID.get(id);
}

export function teamById(id: string): Team | undefined {
  return TEAM_BY_ID.get(id);
}

/** A call's id in the document. */
export function callId(call: Call): string {
  return `${call.from}->${call.to}`;
}
