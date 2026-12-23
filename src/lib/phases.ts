import type { Contest, JuryPhase, JuryTable, Participant } from './types';

/** Rangement des notes de préparation : données avant la table, elles ne dépendent pas d'elle et la table peut encore changer. */
export const PREP = 'prep';

export const PHASE_LABELS: Record<JuryPhase, string> = { prep: 'Avant le chrono', live: 'Dès le départ', tasting: 'Après l\'arrêt' };

type Phases = Pick<Contest, 'phases' | 'roles'>;

/** Quand ce type de jury note. Sans réglage : dès le départ du chrono. */
export const phaseOf = (contest: Phases, roleId: string): JuryPhase => contest.phases?.[roleId] ?? 'live';
const uses = (contest: Phases, phase: JuryPhase) => contest.roles.some((r) => phaseOf(contest, r.id) === phase);
export const hasPrep = (contest: Phases) => uses(contest, 'prep');
export const hasTasting = (contest: Phases) => uses(contest, 'tasting');

/** Réglages à enregistrer, sans les types supprimés. */
export const keepPhases = (contest: Phases): NonNullable<Contest['phases']> =>
  Object.fromEntries(contest.roles.flatMap((r) => (phaseOf(contest, r.id) === 'live' ? [] : [[r.id, phaseOf(contest, r.id)]])));

type Places = Pick<Contest, 'tables' | 'tastingTables'>;
type Placed = Pick<Participant, 'id' | 'tableId' | 'tasteId'>;

/** Tables de dégustation à part des postes. Vide : chaque candidat est dégusté à la table de son passage. */
export const tastingTables = (contest: Places): JuryTable[] => contest.tastingTables ?? [];
/** Postes, puis tables de dégustation. */
export const allPlaces = (contest: Places): JuryTable[] => [...contest.tables, ...tastingTables(contest)];
/** Tables où siège un jury qui note à ce moment-là. */
export const placesFor = (contest: Places, phase: JuryPhase): JuryTable[] =>
  phase === 'tasting' && tastingTables(contest).length ? tastingTables(contest) : contest.tables;

/** Table où ce jury voit ce candidat. null : pas encore choisie. Une seule table de dégustation : c'est forcément elle. */
export function placeOf(contest: Places, phase: JuryPhase, p: Omit<Placed, 'id'>): string | null {
  const tasting = tastingTables(contest);
  if (phase !== 'tasting' || !tasting.length) return p.tableId;
  return tasting.find((t) => t.id === p.tasteId)?.id ?? (tasting.length === 1 ? tasting[0].id : null);
}

/** Cette note compte pour ce candidat : donnée en préparation, à son poste ou à sa table de dégustation. */
export function countsFor(contest: Places, m: { participantId: string; tableId: string }, p: Placed): boolean {
  if (m.participantId !== p.id) return false;
  if (m.tableId === PREP || m.tableId === p.tableId) return true;
  return p.tasteId ? m.tableId === p.tasteId : tastingTables(contest).some((t) => t.id === m.tableId);
}

/** Table sous laquelle ce jury range sa note. */
export const markTable = (contest: Places, phase: JuryPhase, p: Omit<Placed, 'id'>) => (phase === 'prep' ? PREP : (placeOf(contest, phase, p) ?? ''));

/**
 * Le moment de noter est venu. Une note de préparation oubliée se rattrape pendant le passage.
 * Même condition dans firestore.rules (phaseOk).
 */
export function canMark(phase: JuryPhase, p: Pick<Participant, 'status' | 'prepAt'>): boolean {
  if (p.status === 'done') return true;
  if (p.status === 'ongoing') return phase !== 'tasting';
  return phase === 'prep' && p.status === 'arrived' && !!p.prepAt;
}

/** Candidat suivi par ce siège. La préparation voit tout le monde, avant même que la table soit donnée. */
export const follows = (contest: Places, seat: { phase: JuryPhase; tableIds: string[] }, p: Omit<Placed, 'id'>) =>
  seat.phase === 'prep' || seat.tableIds.includes(placeOf(contest, seat.phase, p) ?? '');
