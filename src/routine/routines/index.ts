import type { Routine } from '../types';
import { halay } from './halay';
import { neonGroove } from './neonGroove';
import { neonWarmup } from './neonWarmup';

/** All playable routines, in menu order (easiest first). */
export const ROUTINES: Routine[] = [neonWarmup, halay, neonGroove];

export function findRoutine(id: string | null): Routine {
  return ROUTINES.find((r) => r.id === id) ?? ROUTINES[0];
}
