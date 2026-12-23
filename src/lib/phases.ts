import type { Contest, JuryPhase, JuryRole, JuryTable, Participant, RoamingSeat, Step } from './types';

/** Rangement des notes données avant le chrono : elles ne dépendent pas de la table, qui peut encore changer. */
export const PREP = 'prep';

type Flow = Pick<Contest, 'steps' | 'roles'>;

/** Anciens concours : une seule étape, le passage, où tout le monde note. */
const PASSAGE: Step = { id: 'passage', name: 'Passage', clock: true, roleIds: [] };

/** Toutes les étapes, dans l'ordre choisi par l'organisateur. Un type de jury rangé nulle part note pendant le chrono. */
export function allSteps(contest: Flow): Step[] {
  const steps = contest.steps?.some((s) => s.clock) ? contest.steps : [PASSAGE];
  const known = contest.roles.map((r) => r.id);
  const lost = known.filter((id) => !steps.some((s) => s.roleIds.includes(id)));
  return steps.map((s) => ({ ...s, roleIds: [...s.roleIds.filter((id) => known.includes(id)), ...(s.clock ? lost : [])] }));
}

/** Déplace le chrono sur une autre étape. Il y en a toujours un, et un seul. */
export const withClock = (steps: Step[], id: string): Step[] => steps.map(({ clock: _old, ...s }) => (s.id === id ? { ...s, clock: true } : s));

/** Étapes par lesquelles passe un candidat : une étape sans jury ni chrono est sautée. */
export const stepsOf = (contest: Flow): Step[] => allSteps(contest).filter((s) => s.clock || s.roleIds.length > 0 || !!s.timers?.length);
export const clockIndex = (contest: Flow) => stepsOf(contest).findIndex((s) => s.clock);
const stepIndex = (contest: Flow, roleId: string) => {
  const i = stepsOf(contest).findIndex((s) => s.roleIds.includes(roleId));
  return i < 0 ? clockIndex(contest) : i;
};

/** Moment d'une étape par rapport au chrono. */
export const phaseAt = (contest: Flow, index: number): JuryPhase => {
  const clock = clockIndex(contest);
  return index < clock ? 'prep' : index > clock ? 'tasting' : 'live';
};
export const phaseOf = (contest: Flow, roleId: string) => phaseAt(contest, stepIndex(contest, roleId));
/** Étape d'un type de jury : son rang, son moment, et si elle se fait aux tables à part. */
export function momentOf(contest: Flow, roleId: string): { step: number; phase: JuryPhase; apart: boolean } {
  const step = stepIndex(contest, roleId);
  const phase = phaseAt(contest, step);
  return { step, phase, apart: phase === 'tasting' && !!stepsOf(contest)[step].apart };
}

export const hasPrep = (contest: Flow) => clockIndex(contest) > 0;
export const hasTasting = (contest: Flow) => clockIndex(contest) < stepsOf(contest).length - 1;
/** Au moins une étape après le chrono se fait aux tables à part. */
export const hasApart = (contest: Flow) => stepsOf(contest).some((s, i) => !!s.apart && phaseAt(contest, i) === 'tasting');

/** Étape où en est le candidat. -1 : son parcours n'a pas commencé. Même calcul dans firestore.rules (stepAt). */
export function currentStep(contest: Flow, p: Pick<Participant, 'status' | 'prepAt' | 'step'>): number {
  const clock = clockIndex(contest);
  if (p.status === 'ongoing') return clock;
  if (p.status === 'done') return Math.min(stepsOf(contest).length - 1, Math.max(p.step ?? 0, clock + 1));
  return p.status === 'arrived' && p.prepAt ? Math.min(clock - 1, p.step ?? 0) : -1;
}

/** Étape à ouvrir ensuite. null : la suite est le chrono, ou il n'y en a pas. */
export function nextStep(contest: Flow, p: Pick<Participant, 'status' | 'prepAt' | 'step'>): Step | null {
  const at = currentStep(contest, p);
  const clock = clockIndex(contest);
  return at < 0 || at === clock || at + 1 === clock ? null : (stepsOf(contest)[at + 1] ?? null);
}

/** Nom d'une étape au milieu d'une phrase ou dans un titre de groupe : « Pizza », ou « Après le chrono » s'il y en a plusieurs. */
export function groupLabel(contest: Flow, phase: 'prep' | 'tasting'): string {
  const mine = stepsOf(contest).filter((_, i) => phaseAt(contest, i) === phase);
  return mine.length === 1 ? mine[0].name : phase === 'prep' ? 'Avant le chrono' : 'Après le chrono';
}

/** Ce que vérifient les règles Firestore, qui ne savent pas parcourir une liste. */
export function flowOf(contest: Flow): NonNullable<Contest['flow']> {
  const steps = stepsOf(contest);
  return {
    clock: clockIndex(contest),
    last: steps.length - 1,
    roles: Object.fromEntries(contest.roles.map((r) => [r.id, stepIndex(contest, r.id)])),
    manual: Object.fromEntries(steps.flatMap((s, i) => (s.manual ? [[String(i), s.nextSeats ?? []]] : []))),
    timers: Object.fromEntries(steps.flatMap((s, step) => (s.timers ?? []).map((t) => [t.id, { step, seats: t.seats }]))),
  };
}

/** Parcours proposé à un nouveau concours pizza : l'organisateur change tout dans « Gestion ». */
export const pizzaSteps = (roles: JuryRole[]): Step[] => {
  const after = ['pizza', 'cuisine'];
  return [
    { id: 'preparation', name: 'Préparation', roleIds: [] },
    { id: 'fabrication', name: 'Fabrication', clock: true, timers: [{ id: 'installation', name: 'Installation', limitMin: 3, points: 0, perMinute: false, seats: [] }], roleIds: roles.map((r) => r.id).filter((id) => !after.includes(id)) },
    { id: 'degustation', name: 'Dégustation', apart: true, roleIds: after },
  ];
};

/**
 * Sièges qui vont avec les étapes. Avant le chrono, le candidat n'a pas encore de table : ce jury n'y est pas assis.
 * Les sièges d'origine restent dans le brouillon, pour revenir en arrière sans rien perdre.
 */
export function settle(contest: Contest): Contest {
  const prep = contest.roles.map((r) => r.id).filter((id) => phaseOf(contest, id) === 'prep');
  const seats = contest.seats.filter((s) => !prep.includes(s.roleId));
  const roaming = (contest.roaming ?? []).filter((r) => prep.includes(r.roleId) || !seats.some((s) => s.roleId === r.roleId));
  const added = prep.filter((id) => !roaming.some((r) => r.roleId === id));
  return {
    ...contest,
    seats,
    roaming: [...roaming, ...added.map((roleId): RoamingSeat => ({ id: `avant-${roleId}`, roleId, tableIds: [] }))],
    sharedRoleIds: [...(contest.sharedRoleIds ?? []), ...added.filter((id) => !contest.sharedRoleIds?.includes(id))],
  };
}

type Places = Pick<Contest, 'tables' | 'tastingTables'>;
type Placed = Pick<Participant, 'id' | 'tableId' | 'tasteId'>;

/** Tables à part des postes. Vide : chaque candidat est noté à la table de son passage. */
export const tastingTables = (contest: Places): JuryTable[] => contest.tastingTables ?? [];
/** Postes, puis tables à part. */
export const allPlaces = (contest: Places): JuryTable[] => [...contest.tables, ...tastingTables(contest)];
/** Tables où siège un jury dont l'étape se fait, ou non, aux tables à part. */
export const placesFor = (contest: Places, apart: boolean): JuryTable[] => (apart && tastingTables(contest).length ? tastingTables(contest) : contest.tables);

/** Table où ce jury voit ce candidat. null : pas encore choisie. Une seule table à part : c'est forcément elle. */
export function placeOf(contest: Places, apart: boolean, p: Omit<Placed, 'id'>): string | null {
  const tasting = tastingTables(contest);
  if (!apart || !tasting.length) return p.tableId;
  return tasting.find((t) => t.id === p.tasteId)?.id ?? (tasting.length === 1 ? tasting[0].id : null);
}
/** Table où se trouve le candidat à son étape actuelle. */
export const placeNow = (contest: Flow & Places, p: Participant) => placeOf(contest, p.status === 'done' && !!stepsOf(contest)[currentStep(contest, p)]?.apart, p);

/** Cette note compte pour ce candidat : donnée avant le chrono, à son poste ou à sa table à part. */
export function countsFor(contest: Places, m: { participantId: string; tableId: string }, p: Placed): boolean {
  if (m.participantId !== p.id) return false;
  if (m.tableId === PREP || m.tableId === p.tableId) return true;
  return p.tasteId ? m.tableId === p.tasteId : tastingTables(contest).some((t) => t.id === m.tableId);
}

type Moment = { phase: JuryPhase; apart: boolean };

/** Table sous laquelle ce jury range sa note. */
export const markTable = (contest: Places, at: Moment, p: Omit<Placed, 'id'>) => (at.phase === 'prep' ? PREP : (placeOf(contest, at.apart, p) ?? ''));

/** L'étape de ce jury est ouverte pour ce candidat. Une note oubliée à une étape passée se rattrape. Même condition dans firestore.rules (phaseOk). */
export const canMark = (contest: Flow, step: number, p: Pick<Participant, 'status' | 'prepAt' | 'step'>) => step <= currentStep(contest, p);

/** Candidat suivi par ce siège. Avant le chrono, le jury voit tout le monde, avant même que la table soit donnée. */
export const follows = (contest: Places, seat: Moment & { tableIds: string[] }, p: Omit<Placed, 'id'>) =>
  seat.phase === 'prep' || seat.tableIds.includes(placeOf(contest, seat.apart, p) ?? '');
