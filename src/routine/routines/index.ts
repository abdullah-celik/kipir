import { loadCustomRoutines, routineFromFile, validateRoutineFile } from '../file';
import type { Routine } from '../types';
import { halay } from './halay';
import { neonGroove } from './neonGroove';
import { neonWarmup } from './neonWarmup';

/** Hand-made routines, in menu order (easiest first). */
export const ROUTINES: Routine[] = [neonWarmup, halay, neonGroove];

// Routines exported from the Routine Studio and committed to src/routine/data/.
const dataFiles = import.meta.glob('../data/*.json', { eager: true, import: 'default' });
const DATA_ROUTINES: Routine[] = Object.values(dataFiles)
  .map(validateRoutineFile)
  .filter((f) => f !== null)
  .map((f) => routineFromFile(f));

/** Every playable routine: built-in, from data files, and saved on this device. */
export function allRoutines(): Routine[] {
  return [
    ...ROUTINES,
    ...DATA_ROUTINES,
    ...loadCustomRoutines().map((f) => routineFromFile(f, true)),
  ];
}

export function findRoutine(id: string | null): Routine {
  const all = allRoutines();
  return all.find((r) => r.id === id) ?? all[0];
}
