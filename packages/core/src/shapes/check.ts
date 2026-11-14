import { LIMITS, SIDES } from '../model';
import { isSide } from '../model/constants';
import { PORT_NAME_RE } from '../schema/patterns';
import type { ShapePort } from './types';

const PATH_RE = /^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]*$/;

/**
 * Whether `d` is usable as an outline: path data with no NaN or Infinity,
 * starting with a move, and with every subpath closed. Arcs and curves are
 * not checked for sense, only for characters.
 */
export function isClosedPath(d: unknown): boolean {
  if (typeof d !== 'string' || !PATH_RE.test(d)) return false;
  const cmds = d.replace(/[^A-Za-z]/g, '');
  if (!/^[Mm]/.test(cmds) || !/[Zz]$/.test(cmds)) return false;
  // every move after the first must follow a close
  return !/[^Zz][Mm]/.test(cmds);
}

/** Why `name` cannot name a port, or undefined when it can. */
export function portNameProblem(name: unknown): string | undefined {
  if (typeof name !== 'string') return 'is not a string';
  if (name.length > LIMITS.portNameLength)
    return `is longer than ${LIMITS.portNameLength} characters`;
  const lower = name.toLowerCase();
  if (lower === 'auto' || isSide(lower))
    return 'is reserved (a side name or auto, in any case)';
  if (!PORT_NAME_RE.test(name))
    return 'must be letters, digits, _, . or -, not starting with . or -';
  return undefined;
}

/** Why `port` is not a valid port, or undefined when it is. */
export function portProblem(port: ShapePort): string | undefined {
  const name = portNameProblem(port?.name);
  if (name) return `port name ${JSON.stringify(port?.name)} ${name}`;
  for (const k of ['x', 'y'] as const) {
    const v = port[k];
    if (typeof v !== 'number' || !(v >= 0 && v <= 1))
      return `port ${port.name}: ${k} must be a number from 0 to 1`;
  }
  if (port.dir !== undefined && !SIDES.includes(port.dir))
    return `port ${port.name}: dir must be a side`;
  return undefined;
}

/** The valid ports of a list, the first of each name (ignoring case). */
export function validPorts(ports: readonly ShapePort[]): ShapePort[] {
  const seen = new Set<string>();
  const out: ShapePort[] = [];
  for (const p of ports) {
    if (portProblem(p)) continue;
    const key = p.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}
