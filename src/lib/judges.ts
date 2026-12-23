import { allPlaces, canMark, countsFor, follows, momentOf, phaseOf, placesFor, PREP, tastingTables } from './phases';
import { newId, type Contest, type JudgePerson, type JuryPhase, type Participant, type PlacementChange, type RoamingSeat, type ScoredMark } from './types';

export const seatKey = (tableId: string, seatId: string) => `${tableId}|${seatId}`;

export function judgeName(j: Pick<JudgePerson, 'firstName' | 'lastName'>): string {
  return [j.firstName.trim(), j.lastName.trim().toLocaleUpperCase('fr')].filter(Boolean).join(' ');
}

export function findJudge(contest: Contest, id: string | null | undefined): JudgePerson | undefined {
  return id ? contest.judges?.find((j) => j.id === id) : undefined;
}

export interface SeatInfo {
  /** Identifiant unique du siège à l'écran. */
  key: string;
  /** Vide pour un juge itinérant : voir tableIds. */
  tableId: string;
  seatId: string;
  roleId: string;
  roaming: boolean;
  /** Étape où il note : son rang, son moment, et si elle est aux tables à part. */
  step: number;
  phase: JuryPhase;
  apart: boolean;
  /** Tables dont il note les candidats. */
  tableIds: string[];
  /** Ex. « Table 1 · Technique », « Itinérant 2 · Propreté ». */
  label: string;
  judge?: JudgePerson;
}

/** Clés de `placements` occupées par ce siège : une par table suivie, et celle d'avant le chrono. Les règles Firestore vérifient celle de la note. */
export const placementKeys = (s: SeatInfo) => [...(s.phase === 'prep' ? [PREP] : []), ...s.tableIds].map((t) => seatKey(t, s.seatId));

/** Tables suivies par un juge itinérant, sans celles qui ont été supprimées. */
export function roamingTables(contest: Contest, r: RoamingSeat): string[] {
  const all = placesFor(contest, momentOf(contest, r.roleId).apart).map((t) => t.id);
  const mine = all.filter((t) => r.tableIds.includes(t));
  // Avant le chrono, la table n'est pas encore donnée : ce juge les suit toutes.
  return mine.length && phaseOf(contest, r.roleId) !== 'prep' ? mine : all;
}

export const isRoaming = (contest: Contest, roleId: string) => !!contest.roaming?.some((r) => r.roleId === roleId);
export const isShared = (contest: Contest, roleId: string) => isRoaming(contest, roleId) && !!contest.sharedRoleIds?.includes(roleId);

/** « Toutes les tables », ou « Table 1, Table 3 ». */
export function tablesText(contest: Contest, ids: string[]): string {
  const has = (t: { id: string }) => ids.includes(t.id);
  const tasting = tastingTables(contest);
  if (tasting.length > 1 && tasting.every(has)) return 'Toutes les tables à part';
  return contest.tables.every(has) ? 'Toutes les tables' : allPlaces(contest).filter(has).map((t) => t.name).join(', ');
}

export function allSeats(contest: Contest): SeatInfo[] {
  const roleName = (id: string) => contest.roles.find((r) => r.id === id)?.name ?? 'Juge';
  const fixed = allPlaces(contest).flatMap((t) =>
    // Un siège d'une étape à part est aux tables à part, les autres aux postes.
    contest.seats.filter((s) => placesFor(contest, momentOf(contest, s.roleId).apart).includes(t)).map((s): SeatInfo => {
      const key = seatKey(t.id, s.id);
      return {
        key,
        tableId: t.id,
        seatId: s.id,
        roleId: s.roleId,
        roaming: false,
        ...momentOf(contest, s.roleId),
        tableIds: [t.id],
        label: `${t.name} · ${roleName(s.roleId)}`,
        judge: findJudge(contest, contest.placements?.[key]),
      };
    }),
  );
  const roaming = (contest.roaming ?? []).map((r, i, list): SeatInfo => {
    const rank = list.slice(0, i + 1).filter((x) => x.roleId === r.roleId).length;
    // Le juge reste le même quand ses tables changent : on le retrouve par son siège.
    const held = Object.entries(contest.placements ?? {}).find(([k]) => k.endsWith(`|${r.id}`))?.[1];
    return {
      key: `itinerant|${r.id}`,
      tableId: '',
      seatId: r.id,
      roleId: r.roleId,
      roaming: true,
      ...momentOf(contest, r.roleId),
      tableIds: roamingTables(contest, r),
      label: `Itinérant ${rank} · ${roleName(r.roleId)}`,
      judge: findJudge(contest, held),
    };
  });
  return [...fixed, ...roaming];
}

export function seatOf(contest: Contest, judgeId: string): SeatInfo | undefined {
  return allSeats(contest).find((s) => s.judge?.id === judgeId);
}

export const byName = (a: JudgePerson, b: JudgePerson) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr');

export interface JudgeGroup {
  /** Vide : juges sans type. */
  roleId: string;
  name: string;
  placed: { judge: JudgePerson; seat: SeatInfo }[];
  reserve: JudgePerson[];
  /** Juges en réserve rangés dans un autre type, mais qui peuvent aussi tenir celui-ci. */
  also: JudgePerson[];
}

/** Juges par type de jury, chacun une seule fois : au type de son siège, sinon à sa première spécialité. */
export function groupJudges(contest: Contest, judges: JudgePerson[]): JudgeGroup[] {
  const seats = allSeats(contest);
  const groups = [...contest.roles, { id: '', name: 'Sans type' }].map((r): JudgeGroup => ({ roleId: r.id, name: r.name, placed: [], reserve: [], also: [] }));
  for (const judge of [...judges].sort(byName)) {
    const seat = seats.find((s) => s.judge?.id === judge.id);
    const mine = groups.filter((g) => judge.roleIds.includes(g.roleId));
    const home = groups.find((g) => g.roleId === seat?.roleId) ?? mine[0] ?? groups[groups.length - 1];
    if (seat) home.placed.push({ judge, seat });
    else {
      home.reserve.push(judge);
      for (const g of mine) if (g !== home) g.also.push(judge);
    }
  }
  return groups.filter((g) => g.roleId || g.placed.length || g.reserve.length);
}

export const canHold = (j: JudgePerson, seat: SeatInfo) => j.roleIds.includes(seat.roleId);

/** Sièges au choix pour lancer le chrono ou donner une pénalité : ceux de la composition d'une table, puis les juges itinérants. */
export function seatChoices(contest: Contest): { id: string; label: string; judges: string[] }[] {
  const seats = allSeats(contest);
  return [...contest.seats, ...(contest.roaming ?? [])].map((s, i) => {
    const mine = seats.filter((x) => x.seatId === s.id);
    const role = contest.roles.find((r) => r.id === s.roleId)?.name ?? 'Juge';
    return {
      id: s.id,
      label: mine[0]?.roaming ? mine[0].label : `Siège ${i + 1} · ${role}`,
      judges: mine.flatMap((x) => (x.judge ? [judgeName(x.judge)] : [])),
    };
  });
}

/** Sièges choisis qui existent encore. */
export const keepSeats = (contest: Contest, ids: string[] = []) => {
  const all = seatChoices(contest).map((c) => c.id);
  return ids.filter((id) => all.includes(id));
};
export const clockSeats = (contest: Contest) => keepSeats(contest, contest.clockSeats);

/** Placements encore valables après la suppression d'une table, d'un siège ou d'un juge. */
export function cleanPlacements(contest: Contest): Record<string, string> {
  return Object.fromEntries(allSeats(contest).flatMap((s) => (s.judge ? placementKeys(s).map((k) => [k, s.judge!.id]) : [])));
}

/**
 * Change le juge d'un ou plusieurs sièges. Un juge n'a jamais deux sièges : `moves` doit aussi vider celui qu'il quitte.
 * Le juge qui part est gardé dans pastPlacements, pour que ses notes encore en attente d'envoi soient acceptées.
 */
export function planMoves(
  contest: Contest,
  moves: { seat: SeatInfo; to: JudgePerson | null }[],
  reason: string,
): { patch: Pick<Contest, 'placements' | 'pastPlacements'>; log: PlacementChange[] } {
  const placements = cleanPlacements(contest);
  const past = { ...contest.pastPlacements };
  const at = Date.now();
  const log = moves.map(({ seat, to }, i): PlacementChange => {
    const from = seat.judge;
    for (const key of placementKeys(seat)) {
      if (from) past[key] = [...new Set([...(past[key] ?? []), from.id])];
      if (to) placements[key] = to.id;
      else delete placements[key];
    }
    return {
      id: newId(),
      at: at + i,
      seat: seat.label,
      from: from ? judgeName(from) : '',
      to: to ? judgeName(to) : '',
      reason: reason.trim(),
    };
  });
  return { patch: { placements, pastPlacements: past }, log };
}

type Mark = Pick<ScoredMark, 'participantId' | 'tableId' | 'seatId'>;

/** Ce candidat n'attend plus de note de ce siège. Jury itinérant partagé : la note d'un autre juge itinérant du même type suffit. */
export function seatDone(contest: Contest, marks: Mark[], seat: Pick<SeatInfo, 'seatId' | 'roleId'>, p: Participant): boolean {
  const team = isShared(contest, seat.roleId) ? contest.roaming!.filter((r) => r.roleId === seat.roleId).map((r) => r.id) : [seat.seatId];
  return marks.some((m) => countsFor(contest, m, p) && team.includes(m.seatId));
}

/** Candidats que ce siège peut noter maintenant et n'a pas encore notés. */
export function unscored(contest: Contest, participants: Participant[], marks: Mark[], seat: SeatInfo): Participant[] {
  return participants.filter(
    (p) => follows(contest, seat, p) && canMark(contest, seat.step, p) && !seatDone(contest, marks, seat, p),
  );
}

/** Notes attendues d'un type de jury pour un candidat de cette table. */
export function expectedMarks(contest: Contest, roleId: string, tableId: string | null, received: number): number {
  const seated = contest.seats.filter((s) => s.roleId === roleId).length;
  const roaming = (contest.roaming ?? []).filter((r) => r.roleId === roleId && (!tableId || roamingTables(contest, r).includes(tableId))).length;
  // Partagé : une note suffit, et deux juges partis en même temps sur le même candidat ne gênent pas.
  return seated + (roaming && isShared(contest, roleId) ? Math.max(1, received) : roaming);
}

/** Placements après un changement de sièges ou de tables. Une note en attente d'envoi reste acceptée là où le juge n'est plus. */
export function replan(before: Contest, after: Contest): Pick<Contest, 'placements' | 'pastPlacements'> {
  const placements = cleanPlacements(after);
  const past = { ...before.pastPlacements };
  for (const [key, id] of Object.entries(before.placements ?? {}))
    if (placements[key] !== id) past[key] = [...new Set([...(past[key] ?? []), id])];
  return { placements, pastPlacements: past };
}

/** Avancement de chaque juge itinérant : candidats passés à ses tables qu'il a notés. */
export function roamingProgress(contest: Contest, participants: Participant[], marks: Mark[]): { seat: SeatInfo; done: number; total: number }[] {
  return allSeats(contest)
    .filter((s) => s.roaming)
    .map((seat) => {
      const seen = participants.filter((p) => follows(contest, seat, p) && canMark(contest, seat.step, p));
      const own = seen.filter((p) => marks.some((m) => countsFor(contest, m, p) && m.seatId === seat.seatId));
      return { seat, done: own.length, total: seen.length };
    });
}
