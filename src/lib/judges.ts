import { newId, type Contest, type JudgePerson, type Participant, type PlacementChange, type ScoredMark } from './types';

export const seatKey = (tableId: string, seatId: string) => `${tableId}|${seatId}`;

export function judgeName(j: Pick<JudgePerson, 'firstName' | 'lastName'>): string {
  return [j.firstName.trim(), j.lastName.trim().toLocaleUpperCase('fr')].filter(Boolean).join(' ');
}

export function findJudge(contest: Contest, id: string | null | undefined): JudgePerson | undefined {
  return id ? contest.judges?.find((j) => j.id === id) : undefined;
}

export interface SeatInfo {
  key: string;
  tableId: string;
  seatId: string;
  roleId: string;
  /** Ex. « Table 1 · J Fab ». */
  label: string;
  judge?: JudgePerson;
}

export function allSeats(contest: Contest): SeatInfo[] {
  return contest.tables.flatMap((t) =>
    contest.seats.map((s) => {
      const key = seatKey(t.id, s.id);
      const role = contest.roles.find((r) => r.id === s.roleId)?.name ?? 'Juge';
      return {
        key,
        tableId: t.id,
        seatId: s.id,
        roleId: s.roleId,
        label: `${t.name} · ${role}`,
        judge: findJudge(contest, contest.placements?.[key]),
      };
    }),
  );
}

export function seatOf(contest: Contest, judgeId: string): SeatInfo | undefined {
  return allSeats(contest).find((s) => s.judge?.id === judgeId);
}

export const canHold = (j: JudgePerson, seat: SeatInfo) => j.roleIds.includes(seat.roleId);

/** Placements encore valables après la suppression d'une table, d'un siège ou d'un juge. */
export function cleanPlacements(contest: Contest): Record<string, string> {
  return Object.fromEntries(allSeats(contest).flatMap((s) => (s.judge ? [[s.key, s.judge.id]] : [])));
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
    if (from) past[seat.key] = [...new Set([...(past[seat.key] ?? []), from.id])];
    if (to) placements[seat.key] = to.id;
    else delete placements[seat.key];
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

/** Candidats en piste ou terminés que ce siège n'a pas encore notés. */
export function unscored(participants: Participant[], marks: Pick<ScoredMark, 'participantId' | 'tableId' | 'seatId'>[], seat: SeatInfo): Participant[] {
  return participants.filter(
    (p) =>
      p.tableId === seat.tableId &&
      (p.status === 'ongoing' || p.status === 'done') &&
      !marks.some((m) => m.participantId === p.id && m.tableId === seat.tableId && m.seatId === seat.seatId),
  );
}
