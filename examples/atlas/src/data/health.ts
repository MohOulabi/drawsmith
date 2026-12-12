/*
 * A stand-in for the metrics backend: every two seconds each service gets
 * a new latency and error rate, wandering round its usual figures, with a
 * few incidents played in turn so there is always something to look at.
 * In your app this file is a subscription to Prometheus, Datadog or your
 * own stream; the rest of the app only reads `HealthFeed`.
 */

import { SERVICES, type Service } from './system';

export type Status = 'ok' | 'degraded' | 'down';

export interface Reading {
  /** Latency at the median, in milliseconds (for a queue, its lag in
   *  messages). */
  value: number;
  /** Share of calls that failed, from 0 to 1. */
  errors: number;
  status: Status;
  /** The last readings, oldest first, for a sparkline. */
  history: readonly number[];
}

export interface Snapshot {
  /** How many ticks have passed since the page opened. */
  tick: number;
  /** When this snapshot was taken. */
  at: Date;
  readings: ReadonlyMap<string, Reading>;
}

export interface HealthFeed {
  get(): Snapshot;
  subscribe(listener: () => void): () => void;
  /** Stops the timer. */
  stop(): void;
}

/** How many readings a sparkline shows. */
export const HISTORY = 24;
/** One tick, in milliseconds. */
export const TICK_MS = 2000;

/** What is going wrong, and when, in a loop of 60 ticks: each entry makes
 *  a service slow (`slow`, a factor on its latency) or failing (`errors`)
 *  from tick `from` to tick `to`. */
const SCRIPT: readonly {
  id: string;
  from: number;
  to: number;
  slow?: number;
  errors?: number;
}[] = [
  { id: 'psp-adapter', from: 0, to: 22, slow: 3.1 },
  { id: 'payments', from: 2, to: 22, slow: 2.4 },
  { id: 'email', from: 0, to: 16, errors: 0.14 },
  { id: 'ledger-db', from: 20, to: 42, slow: 3.6 },
  { id: 'ledger', from: 21, to: 42, slow: 2.6 },
  { id: 'search-index', from: 26, to: 40, slow: 2.5 },
  { id: 'feature-store', from: 40, to: 60, errors: 0.22 },
  { id: 'ml-scoring', from: 41, to: 60, slow: 2.8 },
  { id: 'fraud', from: 42, to: 60, slow: 2.3, errors: 0.02 },
  { id: 'warehouse-sync', from: 8, to: 50, slow: 2.6 },
];
const LOOP = 60;

/** A number from 0 to 1 that depends only on its inputs. */
function noise(seed: string, tick: number): number {
  let h = 2166136261 ^ tick;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** The status a latency and an error rate give, against a usual latency. */
export function statusOf(value: number, errors: number, usual: number): Status {
  if (errors >= 0.08) return 'down';
  if (errors >= 0.01 || value >= usual * 2) return 'degraded';
  return 'ok';
}

/** One reading of a service at a tick, with no history. */
export function readingAt(
  service: Service,
  tick: number
): { value: number; errors: number } {
  const t = ((tick % LOOP) + LOOP) % LOOP;
  let slow = 1;
  let errors = 0.0005 + noise(`${service.id}:e`, tick) * 0.003;
  for (const s of SCRIPT) {
    if (s.id !== service.id || t < s.from || t >= s.to) continue;
    // Ramp in over three ticks so a figure climbs rather than jumps.
    const ramp = Math.min(1, (t - s.from + 1) / 3);
    if (s.slow) slow = 1 + (s.slow - 1) * ramp;
    if (s.errors) errors = Math.max(errors, s.errors * ramp);
  }
  const usual = service.kind === 'queue' ? 120 : service.p50;
  const wander = 0.82 + noise(service.id, tick) * 0.36;
  return { value: usual * slow * wander, errors };
}

function usualOf(service: Service): number {
  return service.kind === 'queue' ? 120 : service.p50;
}

/** Every service's reading at a tick, with its history. */
export function snapshotAt(tick: number, services = SERVICES): Snapshot {
  const readings = new Map<string, Reading>();
  for (const service of services) {
    const history: number[] = [];
    for (let t = tick - HISTORY + 1; t <= tick; t++)
      history.push(readingAt(service, t).value);
    const now = readingAt(service, tick);
    readings.set(service.id, {
      value: now.value,
      errors: now.errors,
      status: statusOf(now.value, now.errors, usualOf(service)),
      history,
    });
  }
  return { tick, at: new Date(), readings };
}

/** Starts the stand-in feed: a new snapshot every `TICK_MS`, or with
 *  `held` the first one only, for a picture of the map. */
export function startHealthFeed(held = false): HealthFeed {
  let snapshot = snapshotAt(0);
  const listeners = new Set<() => void>();
  const timer = held
    ? undefined
    : setInterval(() => {
        snapshot = snapshotAt(snapshot.tick + 1);
        for (const listener of listeners) listener();
      }, TICK_MS);
  return {
    get: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop: () => clearInterval(timer),
  };
}

/** A figure as the cards print it: `142 ms`, `1.2 s`, `3.4k msgs`. */
export function formatReading(service: Service, value: number): string {
  if (service.kind === 'queue')
    return value >= 1000
      ? `${(value / 1000).toFixed(1)}k`
      : `${Math.round(value)}`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)} s`;
  if (value >= 100) return `${Math.round(value)} ms`;
  return `${value.toFixed(value < 10 ? 1 : 0)} ms`;
}

/** What a reading's figure measures, for a label. */
export function readingUnit(service: Service): string {
  return service.kind === 'queue' ? 'lag, msgs' : 'p50';
}

export interface Incident {
  date: string;
  severity: 'SEV1' | 'SEV2' | 'SEV3';
  title: string;
  minutes: number;
}

/** Recent incidents, as a status page or an incident tool would list
 *  them. Stand-in data. */
export const INCIDENTS: Readonly<Record<string, readonly Incident[]>> = {
  'psp-adapter': [
    {
      date: '2026-12-11',
      severity: 'SEV2',
      title: 'Card network timeouts in one region',
      minutes: 47,
    },
    {
      date: '2026-11-28',
      severity: 'SEV3',
      title: 'Slow 3-D Secure challenges',
      minutes: 22,
    },
  ],
  payments: [
    {
      date: '2026-12-11',
      severity: 'SEV2',
      title: 'Payment retries piled up behind card network',
      minutes: 51,
    },
  ],
  'ledger-db': [
    {
      date: '2026-12-02',
      severity: 'SEV2',
      title: 'Vacuum blocked writes for 9 minutes',
      minutes: 9,
    },
    {
      date: '2026-11-19',
      severity: 'SEV3',
      title: 'Replica lag over 30 s',
      minutes: 34,
    },
  ],
  ledger: [
    {
      date: '2026-12-02',
      severity: 'SEV2',
      title: 'Postings delayed by Ledger DB writes',
      minutes: 12,
    },
  ],
  email: [
    {
      date: '2026-12-09',
      severity: 'SEV3',
      title: 'Provider throttled bulk sends',
      minutes: 96,
    },
    {
      date: '2026-11-30',
      severity: 'SEV3',
      title: 'Bounce handler crash loop',
      minutes: 18,
    },
  ],
  'feature-store': [
    {
      date: '2026-12-06',
      severity: 'SEV1',
      title: 'Evictions after memory limit change',
      minutes: 27,
    },
  ],
  'ml-scoring': [
    {
      date: '2026-12-06',
      severity: 'SEV1',
      title: 'Scoring fell back to rules for all checkouts',
      minutes: 31,
    },
  ],
  fraud: [
    {
      date: '2026-12-06',
      severity: 'SEV2',
      title: 'Fraud checks slowed checkout',
      minutes: 29,
    },
  ],
  checkout: [
    {
      date: '2026-11-22',
      severity: 'SEV1',
      title: 'Checkout errors after cart schema deploy',
      minutes: 14,
    },
  ],
  search: [
    {
      date: '2026-12-04',
      severity: 'SEV3',
      title: 'Stale results after reindex',
      minutes: 63,
    },
  ],
  'search-index': [
    {
      date: '2026-12-04',
      severity: 'SEV3',
      title: 'Reindex doubled shard count',
      minutes: 63,
    },
  ],
  'warehouse-sync': [
    {
      date: '2026-12-10',
      severity: 'SEV3',
      title: 'Stock counts an hour behind',
      minutes: 72,
    },
  ],
  auth: [
    {
      date: '2026-11-15',
      severity: 'SEV2',
      title: 'Token refresh failures on Android',
      minutes: 38,
    },
  ],
};
