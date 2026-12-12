import { CALLS, type Call } from './system';

/** The calls a service makes: what it depends on. */
export function downstreamOf(id: string, calls: readonly Call[] = CALLS) {
  return calls.filter(c => c.from === id);
}

/** The calls made to a service: who depends on it. */
export function upstreamOf(id: string, calls: readonly Call[] = CALLS) {
  return calls.filter(c => c.to === id);
}

/**
 * What fails with a service: the service and everything that calls it,
 * directly or through others, with the calls between them. This is the
 * blast radius of an outage, walked against the direction of the calls.
 */
export function blastRadius(
  id: string,
  calls: readonly Call[] = CALLS
): { services: Set<string>; calls: Set<Call> } {
  const services = new Set([id]);
  const reached = new Set<Call>();
  const todo = [id];
  while (todo.length) {
    const here = todo.pop() as string;
    for (const call of calls) {
      if (call.to !== here) continue;
      reached.add(call);
      if (!services.has(call.from)) {
        services.add(call.from);
        todo.push(call.from);
      }
    }
  }
  return { services, calls: reached };
}
