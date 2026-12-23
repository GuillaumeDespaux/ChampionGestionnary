import { allSeats, keepSeats, placementKeys, seatDone, type SeatInfo } from './judges';
import { clockIndex, currentStep, follows, hasPrep, hasTasting, nextStep, placeOf, stepsOf, tastingTables } from './phases';
import { allTimers, clearTimers, runKeys, runOf, timersLeft } from './timers';
import { STATUS_LABELS, type Contest, type Participant, type Penalty, type ScoredMark, type Stage } from './types';

type Mark = Pick<ScoredMark, 'participantId' | 'tableId' | 'seatId'>;

// ---------- Ordre de passage ----------

/** Ordre choisi à la main, puis par numéro. Un participant ajouté après un tri passe à la fin. */
export function byPassage(a: Participant, b: Participant): number {
  return (a.order ?? Infinity) === (b.order ?? Infinity) ? a.bib - b.bib : (a.order ?? Infinity) - (b.order ?? Infinity);
}

export const isWaiting = (p: Participant) => p.status === 'registered' || p.status === 'arrived';

/** Déplace un candidat parmi ceux qui attendent. Ne renvoie que les fiches à modifier. */
export function movePassage(participants: Participant[], id: string, to: number): { id: string; patch: Partial<Participant> }[] {
  const list = participants.filter(isWaiting).sort(byPassage);
  const from = list.findIndex((p) => p.id === id);
  if (from < 0) return [];
  const [p] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(list.length, to)), 0, p);
  return list.flatMap((x, i) => (x.order === i + 1 ? [] : [{ id: x.id, patch: { order: i + 1 } }]));
}

// ---------- Changements d'état ----------

/** Le chrono part de zéro. `now` : chronoNow(), la même heure pour toutes les tablettes. */
export const startPatch = (tableId: string, now: number): Partial<Participant> => ({
  status: 'ongoing',
  tableId,
  startedAt: now,
  endedAt: null,
  autoEnded: false,
  noAutoEnd: false,
});
export const endPatch = (now: number, auto = false): Partial<Participant> => ({ status: 'done', endedAt: now, autoEnded: auto });
export const withdrawPatch = (p: Participant): Partial<Participant> => ({ status: 'withdrawn', previousStatus: p.status });
/** Annule « Terminer » (le chrono continue depuis le vrai départ) ou « Forfait » (retour à l'état d'avant). */
export function undoPatch(p: Participant): Partial<Participant> {
  if (p.status === 'withdrawn') return { status: p.previousStatus ?? (p.arrivedAt ? 'arrived' : 'registered') };
  // Sans noAutoEnd, un candidat déjà noté par tous serait terminé à nouveau tout de suite.
  return { status: 'ongoing', endedAt: null, autoEnded: false, noAutoEnd: true };
}
/** « Marquer arrivé » touché par erreur : possible tant qu'il n'est entré dans aucune étape, que le passage n'a pas commencé et que personne ne l'a noté. */
export const canUnarrive = (p: Participant, marks: { participantId: string }[]) =>
  p.status === 'arrived' && !p.startedAt && !p.prepAt && !runKeys(p).length && !marks.some((m) => m.participantId === p.id);
/** Le candidat redevient « Inscrit » et garde sa table. */
export const unarrivePatch = (p: Participant, at: number, device: string): Partial<Participant> => ({
  status: 'registered',
  arrivedAt: null,
  arrivalUndos: [...(p.arrivalUndos ?? []), { at, device }],
});
export const requeuePatch = (p: Participant): Partial<Participant> => ({ status: 'arrived', startedAt: null, endedAt: null, autoEnded: false, noAutoEnd: false, ...clearTimers(p) });

// ---------- Étapes avant et après le chrono ----------

/** Arrivé, attend d'entrer dans la première étape. */
export const isExpected = (p: Participant) => p.status === 'arrived' && !p.prepAt;
export const inPrep = (p: Participant) => p.status === 'arrived' && !!p.prepAt;
/** `seat` : siège du juge qui le fait entrer (vérifié par les règles Firestore). Absent : l'organisateur. */
export const prepPatch = (enter: boolean, now: number, seat?: string): Partial<Participant> => ({ prepAt: enter ? now : null, ...(seat ? { prepSeat: seat } : { step: 0 }) });

/** Ouvre l'étape suivante. `seat` : siège du juge qui le décide (vérifié par les règles Firestore). */
export const stepPatch = (contest: Contest, p: Participant, seat?: SeatInfo): Partial<Participant> => ({
  step: currentStep(contest, p) + 1,
  ...(seat && { stepBy: placementKeys(seat)[0] }),
});

/** Étape affichée. « tasting » : de l'arrêt du chrono à la dernière note attendue et au dernier chrono en plus. */
export function stageOf(contest: Contest, marks: Mark[], p: Participant): Stage {
  if (inPrep(p) && hasPrep(contest)) return 'prep';
  return p.status === 'done' && hasTasting(contest) && (!allMarksIn(contest, marks, p) || timersLeft(contest, p).length > 0) ? 'tasting' : p.status;
}

/** « En cours », « Terminé », ou le nom de l'étape donné par l'organisateur. */
export function stageLabel(contest: Contest, marks: Mark[], p: Participant): string {
  const stage = stageOf(contest, marks, p);
  return stage === 'prep' || stage === 'tasting' ? stepsOf(contest)[currentStep(contest, p)].name : STATUS_LABELS[stage];
}
/** Candidats à cette étape en ce moment, dans l'ordre où ils y sont entrés. */
export const atStep = (contest: Contest, marks: Mark[], participants: Participant[], index: number) =>
  participants
    .filter((p) => ['prep', 'tasting'].includes(stageOf(contest, marks, p)) && currentStep(contest, p) === index)
    .sort((a, b) => (a.endedAt ?? a.prepAt ?? 0) - (b.endedAt ?? b.prepAt ?? 0));

/** Sièges dont la note manque encore, pour dire à l'organisateur qui on attend. */
export const missingSeats = (contest: Contest, marks: Mark[], p: Participant) =>
  allSeats(contest).filter((s) => follows(contest, s, p) && !seatDone(contest, marks, s, p));

/** Une note d'avant le chrono manque encore. */
export const prepMissing = (contest: Contest, marks: Mark[], p: Participant) => missingSeats(contest, marks, p).some((s) => s.phase === 'prep');
/** Notes qui manquent à l'étape où il en est. */
export const missingHere = (contest: Contest, marks: Mark[], p: Participant) => missingSeats(contest, marks, p).filter((s) => s.step === currentStep(contest, p));

/** Plusieurs tables à part, et la sienne n'est pas choisie : ses juges ne le voient pas. */
export const apartMissing = (contest: Contest, p: Participant) => tastingTables(contest).length > 1 && allSeats(contest).some((s) => s.apart) && !placeOf(contest, true, p);

/** Candidats dont l'étape suivante s'ouvre toute seule : toutes les notes de leur étape sont là, et ses chronos sont arrêtés. */
export const toAdvance = (contest: Contest, marks: Mark[], participants: Participant[]): Participant[] =>
  participants.filter((p) => {
    const step = stepsOf(contest)[currentStep(contest, p)];
    return !!nextStep(contest, p) && !step.manual && !(step.apart && apartMissing(contest, p)) && !missingHere(contest, marks, p).length && !timersLeft(contest, p).length;
  });

// ---------- Qui lance le chrono ----------

/** Candidats arrivés que ces tables attendent, dans l'ordre de passage, à la dernière étape d'avant le chrono s'il y en a une. Sans table : seulement si le concours n'en a qu'une. */
export function nextUp(contest: Pick<Contest, 'tables' | 'roles' | 'steps'>, participants: Participant[], tableIds: string[]): Participant[] {
  return participants
    .filter((p) => (hasPrep(contest) ? inPrep(p) && currentStep(contest, p) === clockIndex(contest) - 1 : p.status === 'arrived') && (p.tableId ? tableIds.includes(p.tableId) : contest.tables.length === 1))
    .sort(byPassage);
}

/** Dernier chrono arrêté à ces tables, tant que personne d'autre n'y est parti : une erreur se rattrape. */
export function lastStopped(participants: Participant[], tableIds: string[]): Participant | undefined {
  const here = participants.filter((p) => p.tableId && tableIds.includes(p.tableId));
  const busy = new Set(here.filter((p) => p.status === 'ongoing').map((p) => p.tableId));
  return here
    .filter((p) => p.status === 'done' && p.startedAt && p.endedAt && !busy.has(p.tableId))
    .sort((a, b) => b.endedAt! - a.endedAt!)[0];
}

/** Tous les juges attendus ont noté : le passage peut se terminer tout seul. */
export function allMarksIn(contest: Contest, marks: Mark[], p: Participant): boolean {
  if (!p.tableId || apartMissing(contest, p)) return false;
  const seats = allSeats(contest).filter((s) => follows(contest, s, p));
  return seats.length > 0 && seats.every((s) => seatDone(contest, marks, s, p));
}

export function toAutoEnd(contest: Contest, marks: Mark[], participants: Participant[]): Participant[] {
  if (contest.autoEnd === false) return [];
  return participants.filter((p) => p.status === 'ongoing' && !p.noAutoEnd && allMarksIn(contest, marks, p));
}

// ---------- Chrono ----------

/** Durée du passage en ms, en cours ou terminé. null : pas démarré. */
export function elapsed(p: Participant, now: number): number | null {
  if (!p.startedAt || isWaiting(p)) return null;
  const end = p.status === 'ongoing' ? now : p.endedAt;
  return end ? Math.max(0, end - p.startedAt) : null;
}

/** 4:05, 1:02:09. */
export function clockText(ms: number): string {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/**
 * Écart entre l'heure du serveur (en-tête HTTP, à la seconde) et celle de la tablette. null : réponse inutilisable.
 * Sous 2 s, c'est l'imprécision de la mesure : la tablette est à l'heure.
 */
export function clockOffset(serverDate: string | null, before: number, after: number): number | null {
  const server = serverDate ? Date.parse(serverDate) : NaN;
  if (Number.isNaN(server) || after - before > 10_000) return null;
  const diff = Math.round(server + 500 - (before + after) / 2);
  return Math.abs(diff) < 2000 ? 0 : diff;
}

export const limitMs = (contest: Contest) => (contest.timing?.limitMin ?? 0) * 60_000;

/** Secondes entières au-delà du temps limite (0 : dans les temps, ou pas de limite). */
export const overSeconds = (contest: Contest, ms: number | null) => overLimit(limitMs(contest), ms);
export function overLimit(limit: number, ms: number | null): number {
  return limit && ms !== null ? Math.max(0, Math.floor((ms - limit) / 1000)) : 0;
}

// ---------- Pénalités ----------

export const DEFAULT_PENALTIES = [
  { id: 'retard', name: 'Retard', points: 10 },
  { id: 'regle', name: 'Règle non respectée', points: 20 },
];

/** Disqualification et dépassement de temps : pas des types saisis, mais l'organisateur choisit aussi qui les applique. */
export const DISQUALIFY = 'dq';
export const TIME = 'temps';

/** Tout ce qui peut être confié à un juge. */
export const penaltyKinds = (contest: Contest) => [
  ...(contest.penaltyTypes ?? DEFAULT_PENALTIES).filter((x) => x.name.trim()),
  { id: DISQUALIFY, name: 'Disqualification', points: 0 },
  { id: TIME, name: 'Dépassement de temps', points: 0 },
];

/** Droits à enregistrer : sans les sièges ni les types supprimés, avec les points à jour. */
export const penaltyRights = (contest: Contest): NonNullable<Contest['penaltyRights']> =>
  Object.fromEntries(
    penaltyKinds(contest).flatMap(({ id, points }) => {
      const seats = keepSeats(contest, contest.penaltyRights?.[id]?.seats);
      return seats.length ? [[id, { seats, points }]] : [];
    }),
  );

export const penaltiesFor = (contest: Contest, seatId: string) => penaltyKinds(contest).filter((x) => contest.penaltyRights?.[x.id]?.seats.includes(seatId));

const two = (n: number) => String(n).padStart(2, '0');
/** « motif, par Claire MOREAU à 14:05 » quand un juge l'a donnée. */
const signed = (x: Penalty) => {
  const at = new Date(x.at);
  return [x.reason, x.judgeName && `par ${x.judgeName} à ${two(at.getHours())}:${two(at.getMinutes())}`].filter(Boolean).join(', ');
};

export interface PenaltyLine {
  id: string;
  name: string;
  points: number;
  reason: string;
  /** Calculée d'après le chrono. */
  auto: boolean;
}

export interface PenaltyResult {
  lines: PenaltyLine[];
  points: number;
  /** Motif de la disqualification. */
  disqualified: string | null;
  /** Passage terminé tout seul (fin exacte inconnue) : l'organisateur doit décider si le dépassement compte. */
  undecided: PenaltyLine | null;
  /** L'organisateur a annulé la pénalité de temps. */
  waived: boolean;
  /** Chronos en plus dont l'organisateur a annulé la pénalité. */
  waivedTimers: { id: string; name: string }[];
}

/** Décision datée de maintenant. */
export const decision = (participantId: string, x: Partial<Penalty> & Pick<Penalty, 'id' | 'kind'>): Penalty => ({
  participantId,
  name: '',
  points: 0,
  reason: '',
  at: Date.now(),
  ...x,
});

export const timePenaltyId = (participantId: string) => `${participantId}_temps`;

export function penaltiesOf(contest: Contest, p: Participant, all: Penalty[]): PenaltyResult {
  const mine = all.filter((x) => x.participantId === p.id);
  const lines: PenaltyLine[] = mine
    .filter((x) => x.kind === 'points')
    .sort((a, b) => a.at - b.at)
    .map((x) => ({ id: x.id, name: x.name, points: x.points, reason: signed(x), auto: false }));
  const over = p.status === 'done' ? overSeconds(contest, elapsed(p, 0)) : 0;
  const { points = 0, perMinute = false } = contest.timing ?? {};
  let undecided: PenaltyLine | null = null;
  // Une décision sur un chrono en plus a son propre identifiant : elle ne touche pas le chrono principal.
  const extra = (id: string) => `${timePenaltyId(p.id)}_${id}`;
  const main = mine.filter((x) => !x.id.startsWith(extra('')));
  const counted = main.find((x) => x.kind === 'timeCounted');
  const waived = main.some((x) => x.kind === 'timeWaived');
  const waivedTimers: PenaltyResult['waivedTimers'] = [];
  if (over && points && !waived) {
    const line = {
      id: timePenaltyId(p.id),
      name: 'Temps dépassé',
      points: perMinute ? points * Math.ceil(over / 60) : points,
      reason: [`+${clockText(over * 1000)}`, counted?.judgeName && signed(counted)].filter(Boolean).join(' · '),
      auto: true,
    };
    if (p.autoEnded && !counted) undecided = line;
    else lines.unshift(line);
  }
  for (const t of [...allTimers(contest)].reverse()) {
    const run = runOf(p, t.id);
    const late = run?.endedAt ? overLimit(t.limitMin * 60_000, run.endedAt - run.startedAt) : 0;
    if (!late || !t.points) continue;
    const id = extra(t.id);
    if (mine.some((x) => x.id === id && x.kind === 'timeWaived')) waivedTimers.unshift({ id, name: t.name });
    else lines.unshift({ id, name: `${t.name} : temps dépassé`, points: t.perMinute ? t.points * Math.ceil(late / 60) : t.points, reason: `+${clockText(late * 1000)}`, auto: true });
  }
  const dq = mine.find((x) => x.kind === 'disqualified');
  return { lines, points: lines.reduce((s, l) => s + l.points, 0), disqualified: dq ? signed(dq) || 'Sans motif' : null, undecided, waived: waived && over > 0, waivedTimers };
}
