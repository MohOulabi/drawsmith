import { blueprint } from './blueprint';
import { brutalist } from './brutalist';
import { editorial } from './editorial';
import type { Look } from './look';
import { soft } from './soft';
import { terminal } from './terminal';
import { transit } from './transit';

/** The looks the switcher offers, in order. */
export const LOOKS: readonly Look[] = [
  blueprint,
  editorial,
  soft,
  brutalist,
  transit,
  terminal,
];
