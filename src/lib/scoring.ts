import { expectedMarks } from './judges';
import { penaltiesOf, type PenaltyResult } from './passage';
import type { Contest, Criterion, JuryRole, Participant, Penalty, Score } from './types';

/** Points d'un critère à partir d'une note sur 100. */
export function toPoints(c: Criterion, pct: number | undefined): number {
  return ((pct ?? 0) * c.max) / 100;
}

export function pointsFor(role: JuryRole, values: Record<string, number>): number {
  return role.criteria.reduce((s, c) => s + toPoints(c, values[c.id]), 0);
}

export function roleMax(role: JuryRole): number {
  return role.criteria.reduce((s, c) => s + c.max, 0);
}

export function maxTotal(contest: Contest): number {
  return contest.roles.reduce((s, r) => s + roleMax(r), 0);
}

/** Points d'une note avec la grille actuelle : changer un poids met à jour les notes déjà données. */
export function scorePoints(contest: Contest, s: Score): number {
  const role = contest.roles.find((r) => r.id === s.roleId);
  // Un critère ajouté après coup n'a pas de note : on garde les points calculés à l'envoi.
  return role?.criteria.length && role.criteria.every((c) => s.values[c.id] !== undefined) ? pointsFor(role, s.values) : s.points;
}

export interface RoleResult {
  role: JuryRole;
  /** Moyenne des juges de ce rôle ayant noté (en points), null si aucune note. */
  average: number | null;
  received: number;
  expected: number;
}

export interface Result {
  participant: Participant;
  /** Somme, sur les rôles, de la moyenne des juges du rôle. */
  gross: number | null;
  penalties: PenaltyResult;
  /** Total après pénalités, jamais sous zéro. */
  total: number | null;
  perRole: RoleResult[];
  received: number;
  expected: number;
  complete: boolean;
  rank: number | null;
}

/**
 * Note d'un participant : pour chaque type de jury, moyenne des juges de ce type
 * (ex. 2 juges Cuisine → moyenne des deux), puis somme des types.
 */
export function computeResult(contest: Contest, p: Participant, scores: Score[], penalties: Penalty[] = []): Omit<Result, 'rank'> {
  const mine = scores.filter((s) => s.participantId === p.id && s.tableId === p.tableId);
  const perRole = contest.roles.map((role) => {
    const rs = mine.filter((s) => s.roleId === role.id);
    return {
      role,
      average: rs.length ? rs.reduce((a, s) => a + scorePoints(contest, s), 0) / rs.length : null,
      received: rs.length,
      expected: expectedMarks(contest, role.id, p.tableId, rs.length),
    };
  });
  const scored = perRole.filter((r) => r.average !== null);
  // Arrondi très fin : deux totaux égaux restent ex-aequo malgré les virgules des pourcentages.
  const gross = scored.length ? Math.round(scored.reduce((a, r) => a + (r.average ?? 0), 0) * 1e6) / 1e6 : null;
  const found = penaltiesOf(contest, p, penalties);
  return {
    participant: p,
    gross,
    penalties: found,
    total: gross === null ? null : Math.max(0, Math.round((gross - found.points) * 1e6) / 1e6),
    perRole,
    received: perRole.reduce((a, r) => a + r.received, 0),
    expected: perRole.reduce((a, r) => a + r.expected, 0),
    complete: perRole.every((r) => r.received >= r.expected),
  };
}

/** Classement par total décroissant ; ex-aequo = même rang. Un candidat disqualifié n'a pas de rang et n'est pas dans la liste. */
export function ranking(
  contest: Contest,
  participants: Participant[],
  scores: Score[],
  keep?: (p: Participant) => boolean,
  penalties: Penalty[] = [],
): Result[] {
  const rows = participants
    .filter((p) => p.status !== 'withdrawn' && (!keep || keep(p)))
    .map((p) => computeResult(contest, p, scores, penalties))
    .filter((r) => r.total !== null && !r.penalties.disqualified)
    .sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
  let last: number | null = null;
  let lastRank = 0;
  return rows.map((r, i) => {
    const rank = r.total === last ? lastRank : i + 1;
    last = r.total;
    lastRank = rank;
    return { ...r, rank };
  });
}

export function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined) return '–';
  const txt = n.toFixed(digits);
  return digits > 0 ? txt.replace(/\.?0+$/, '') : txt;
}

type Mark = { participantId: string; tableId: string };

/** Le candidat a déjà une note à sa table : le changer de table la retirerait du classement. */
export function hasMarks(p: Participant, marks: Mark[]): boolean {
  return marks.some((m) => m.participantId === p.id && m.tableId === p.tableId);
}

/** Notes données à une autre table que celle du candidat : elles ne comptent pas. */
export function strayMarks<M extends Mark>(p: Participant, marks: M[]): M[] {
  return marks.filter((m) => m.participantId === p.id && m.tableId !== p.tableId);
}
