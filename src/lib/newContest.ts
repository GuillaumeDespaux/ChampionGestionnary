import { flowOf } from './phases';
import { newId, type JuryTable, type NewContest, type Step } from './types';

export const MAX_TABLES = 50;

/**
 * Passe à `count` éléments : ajoute à la fin ou retire les derniers. `saved` : ceux déjà enregistrés. Un « − » de trop suivi
 * d'un « + » reprend le même, avec ses candidats et ses notes, au lieu d'en créer un nouveau.
 */
export function resize<X extends { id: string }>(list: X[], count: number, saved: X[], make: (now: X[]) => X): X[] {
  const next = list.slice(0, count);
  while (next.length < count) next.push(saved.find((x) => !next.some((n) => n.id === x.id)) ?? make(next));
  return next;
}

export function resizeTables(tables: JuryTable[], count: number, saved: JuryTable[] = [], prefix = 'Table'): JuryTable[] {
  return resize(tables, count, saved, (now) => {
    let n = now.length + 1;
    while (now.some((t) => t.name.trim() === `${prefix} ${n}`)) n++;
    return { id: `${newId()}${n}`, name: `${prefix} ${n}`, judges: {} };
  });
}

/** Un concours neutre, quel que soit le métier : l'organisateur crée lui-même sa grille, ses étapes et ses champs dans « Gestion ». */
export function buildContest(name: string, discipline: string, tableCount: number): NewContest {
  const steps: Step[] = [{ id: 'passage', name: 'Passage', clock: true, roleIds: [] }];
  return {
    name,
    discipline,
    status: 'draft',
    roles: [],
    seats: [],
    tables: resizeTables([], tableCount),
    participantFields: [],
    judges: [],
    placements: {},
    steps,
    flow: flowOf({ roles: [], steps }),
    speakerMessage: '',
  };
}
