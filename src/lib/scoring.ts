import { expectedMarks } from './judges';
import { penaltiesOf, type PenaltyResult } from './passage';
import { countsFor, momentOf, placeOf } from './phases';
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
  /** À égalité de total avec un voisin du classement : ce qui les a départagés. */
  tieBrokenBy?: string;
  perRole: RoleResult[];
  received: number;
  expected: number;
  complete: boolean;
  rank: number | null;
}

/**
 * Note d'un participant : pour chaque type de jury, moyenne des juges de ce type
 * (ex. 2 juges Technique → moyenne des deux), puis somme des types.
 */
export function computeResult(contest: Contest, p: Participant, scores: Score[], penalties: Penalty[] = []): Omit<Result, 'rank'> {
  const mine = scores.filter((s) => countsFor(contest, s, p));
  const perRole = contest.roles.map((role) => {
    const rs = mine.filter((s) => s.roleId === role.id);
    return {
      role,
      average: rs.length ? rs.reduce((a, s) => a + scorePoints(contest, s), 0) / rs.length : null,
      received: rs.length,
      expected: expectedMarks(contest, role.id, placeOf(contest, momentOf(contest, role.id).apart, p), rs.length),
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

/** Nom d'une règle de départage ; null si le type ou le critère n'existe plus. */
export function tieLabel(contest: Contest, key: string): string | null {
  const [kind, id] = [key.slice(0, 5), key.slice(5)];
  if (kind === 'role:') return contest.roles.find((r) => r.id === id)?.name ?? null;
  for (const r of contest.roles) {
    const c = r.criteria.find((x) => x.id === id);
    if (c) return `${c.name} (${r.name})`;
  }
  return null;
}

/** Points qui départagent : moyenne du type de jury, ou moyenne des juges sur un critère. Sans note : perd l'égalité. */
function tieValue(contest: Contest, r: Omit<Result, 'rank'>, scores: Score[], key: string): number {
  const id = key.slice(5);
  const p = r.participant;
  if (key.startsWith('role:')) return round6(r.perRole.find((x) => x.role.id === id)?.average ?? -1);
  const role = contest.roles.find((x) => x.criteria.some((c) => c.id === id));
  const c = role?.criteria.find((x) => x.id === id);
  if (!role || !c) return 0;
  const marks = scores.filter((s) => countsFor(contest, s, p) && s.roleId === role.id && s.values[id] !== undefined);
  return marks.length ? round6(marks.reduce((a, s) => a + toPoints(c, s.values[id]), 0) / marks.length) : -1;
}
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Classement par total décroissant ; égalité départagée par contest.tieBreak, sinon ex-aequo = même rang. Un candidat disqualifié n'a pas de rang et n'est pas dans la liste. */
export function ranking(
  contest: Contest,
  participants: Participant[],
  scores: Score[],
  keep?: (p: Participant) => boolean,
  penalties: Penalty[] = [],
): Result[] {
  const keys = (contest.tieBreak ?? []).filter((k) => tieLabel(contest, k));
  const rows = participants
    .filter((p) => p.status !== 'withdrawn' && (!keep || keep(p)))
    .map((p) => computeResult(contest, p, scores, penalties))
    .filter((r) => r.total !== null && !r.penalties.disqualified)
    .map((r) => ({ r, ties: keys.map((k) => tieValue(contest, r, scores, k)) }));
  /** Premier départage qui sépare deux candidats au même total ; -1 si vraiment ex-aequo. */
  const split = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.ties.findIndex((v, i) => v !== b.ties[i]);
  rows.sort((a, b) => {
    if (a.r.total !== b.r.total) return (b.r.total ?? 0) - (a.r.total ?? 0);
    const i = split(a, b);
    return i < 0 ? 0 : b.ties[i] - a.ties[i];
  });
  let lastRank = 0;
  return rows.map((x, i) => {
    const near = [rows[i - 1], rows[i + 1]].filter((y) => y && y.r.total === x.r.total);
    const by = Math.max(-1, ...near.map((y) => split(x, y)));
    if (!(i > 0 && rows[i - 1].r.total === x.r.total && split(rows[i - 1], x) < 0)) lastRank = i + 1;
    return { ...x.r, rank: lastRank, ...(by >= 0 && { tieBrokenBy: tieLabel(contest, keys[by]) ?? undefined }) };
  });
}

export function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined) return '–';
  const txt = n.toFixed(digits);
  return digits > 0 ? txt.replace(/\.?0+$/, '') : txt;
}

type Mark = { participantId: string; tableId: string };

/** Le candidat a déjà une note à sa table : le changer de table la retirerait du classement. Une note de préparation n'y est pas liée. */
export function hasMarks(p: Participant, marks: Mark[]): boolean {
  return marks.some((m) => m.participantId === p.id && m.tableId === p.tableId);
}

/** Notes données à une autre table que celle du candidat : elles ne comptent pas. */
export function strayMarks<M extends Mark>(contest: Contest, p: Participant, marks: M[]): M[] {
  return marks.filter((m) => m.participantId === p.id && !countsFor(contest, m, p));
}
