import type { SeatInfo } from './judges';
import { clockIndex, currentStep, follows, stepsOf } from './phases';
import type { Contest, Participant, StepTimer, TimerKey, TimerRun } from './types';

/**
 * Chronos en plus du chrono principal (ex. « Installation », 3 min) : ils ne changent pas l'état du candidat.
 * Chacun a son champ sur la fiche : deux tablettes hors ligne n'effacent pas le chrono l'une de l'autre.
 */
export const timerKey = (id: string): TimerKey => `timer_${id}`;
export const runOf = (p: Participant, id: string): TimerRun | null => p[timerKey(id)] ?? null;
/** Chronos déjà lancés sur cette fiche, même ceux que l'organisateur a supprimés depuis. */
export const runKeys = (p: Participant) => (Object.keys(p) as TimerKey[]).filter((k) => k.startsWith('timer_') && !!p[k]);
/** Remise à zéro de tous ses chronos en plus. */
export const clearTimers = (p: Participant): Partial<Participant> => {
  const keys = runKeys(p);
  return keys.length ? { ...Object.fromEntries(keys.map((k) => [k, null])), timerBy: '' } : {};
};

/** `atClock` : dans l'étape du chrono principal, donc avant lui. */
export interface PlacedTimer extends StepTimer {
  step: number;
  atClock: boolean;
}
type Setup = Pick<Contest, 'steps' | 'roles' | 'tables' | 'tastingTables'>;

export const allTimers = (contest: Pick<Contest, 'steps' | 'roles'>): PlacedTimer[] =>
  stepsOf(contest).flatMap((s, step) => (s.timers ?? []).map((t) => ({ ...t, step, atClock: !!s.clock })));

/** Nom du chrono principal : celui de son étape. */
export const mainName = (contest: Pick<Contest, 'steps' | 'roles'>) => stepsOf(contest)[clockIndex(contest)].name;

/** Table de son passage : la sienne, ou la seule du concours. */
const stageTable = (contest: Setup, p: Participant) => p.tableId ?? (contest.tables.length === 1 ? contest.tables[0].id : null);

/** Chronos en plus qui concernent le candidat maintenant, dans l'ordre : ceux de son étape, puis ceux d'avant le chrono principal. */
export function timersNow(contest: Setup, p: Participant): PlacedTimer[] {
  if (p.status !== 'arrived' && p.status !== 'done') return [];
  const clock = clockIndex(contest);
  const at = currentStep(contest, p);
  const ready = p.status === 'arrived' && at === clock - 1 && !!stageTable(contest, p);
  return allTimers(contest).filter((t) => (t.atClock ? ready : t.step === at));
}

/** Un seul chrono tourne à la fois pour un candidat. */
export const runningTimer = (contest: Setup, p: Participant) => timersNow(contest, p).find((t) => runOf(p, t.id) && !runOf(p, t.id)!.endedAt);

/** Chronos de l'étape où il en est qui ne sont pas encore arrêtés : elle n'est pas finie. */
export const timersLeft = (contest: Setup, p: Participant) => timersNow(contest, p).filter((t) => !t.atClock && !runOf(p, t.id)?.endedAt);

/** Ce siège a été choisi pour ce chrono, et le candidat est devant lui. Même condition dans firestore.rules (runsTimer). */
export const canRun = (contest: Setup, t: StepTimer, seat: SeatInfo, p: Participant) =>
  t.seats.includes(seat.seatId) && (follows(contest, seat, p) || seat.tableIds.includes(stageTable(contest, p) ?? ''));

/** Prochain chrono à lancer. `seat` absent : l'organisateur, qui peut tous les lancer. */
export function nextTimer(contest: Setup, p: Participant, seat?: SeatInfo): PlacedTimer | undefined {
  if (runningTimer(contest, p)) return undefined;
  return timersNow(contest, p).find((t) => !runOf(p, t.id) && (!seat || canRun(contest, t, seat, p)));
}

/** Dernier chrono arrêté, tant que rien n'a démarré depuis : une erreur se rattrape. */
export function lastTimer(contest: Setup, p: Participant, seat?: SeatInfo): PlacedTimer | undefined {
  if (runningTimer(contest, p)) return undefined;
  const last = timersNow(contest, p)
    .filter((t) => runOf(p, t.id))
    .sort((a, b) => runOf(p, b.id)!.endedAt! - runOf(p, a.id)!.endedAt!)[0];
  return last && (!seat || canRun(contest, last, seat, p)) ? last : undefined;
}

const by = (t: StepTimer, seat?: SeatInfo) => ({ timerBy: `${t.id}|${seat?.seatId ?? ''}` });
/** `now` : chronoNow(), la même heure pour toutes les tablettes. */
export const startTimer = (contest: Setup, p: Participant, t: PlacedTimer, now: number, seat?: SeatInfo): Partial<Participant> => ({
  [timerKey(t.id)]: { startedAt: now, endedAt: null },
  ...by(t, seat),
  ...(t.atClock && !p.tableId && { tableId: stageTable(contest, p) }),
});
export const stopTimer = (p: Participant, t: StepTimer, now: number, seat?: SeatInfo): Partial<Participant> => ({
  [timerKey(t.id)]: { startedAt: runOf(p, t.id)!.startedAt, endedAt: now },
  ...by(t, seat),
});
export const resumeTimer = (p: Participant, t: StepTimer, seat?: SeatInfo): Partial<Participant> => ({
  [timerKey(t.id)]: { startedAt: runOf(p, t.id)!.startedAt, endedAt: null },
  ...by(t, seat),
});

/** Quelqu'un d'autre occupe cette table : en piste, ou un chrono d'avant le passage tourne. */
export const busyAt = (contest: Setup, participants: Participant[], tableId: string, except: string) =>
  participants.find((o) => o.id !== except && o.tableId === tableId && (o.status === 'ongoing' || !!runningTimer(contest, o)?.atClock));
