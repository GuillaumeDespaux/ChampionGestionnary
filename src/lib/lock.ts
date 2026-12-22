import { fmt } from './scoring';
import type { Contest, JuryRole, Score, ScoreChange } from './types';

/** Concours terminé et classement publié : plus aucune note ne change, sauf celles que l'organisateur rouvre. */
export const isLocked = (contest: Contest) => contest.status === 'finished' && !!contest.resultsPublished;

export const isReopened = (contest: Contest, scoreId: string) => !!contest.reopened?.[scoreId];

export const canScore = (contest: Contest, scoreId: string) => !isLocked(contest) || isReopened(contest, scoreId);

/** Rouvre ou referme une note. */
export function reopenPatch(contest: Contest, scoreId: string, open: boolean): Partial<Contest> {
  const { [scoreId]: _drop, ...rest } = contest.reopened ?? {};
  return { reopened: open ? { ...rest, [scoreId]: true } : rest };
}

/** Ligne d'historique d'une correction. null : première note, ou rien n'a changé. */
export function scoreChange(before: Score | undefined, after: Score, by: 'judge' | 'organizer'): ScoreChange | null {
  if (!before) return null;
  const keys = [...new Set([...Object.keys(before.values), ...Object.keys(after.values)])];
  if (keys.every((k) => before.values[k] === after.values[k])) return null;
  return {
    id: `${after.id}_${after.submittedAt}`,
    scoreId: after.id,
    participantId: after.participantId,
    tableId: after.tableId,
    seatId: after.seatId,
    judgeId: after.judgeId ?? null,
    judgeName: after.judgeName,
    by,
    at: after.submittedAt,
    before: before.values,
    values: after.values,
    ...(after.round && { round: after.round }),
  };
}

/** « Goût : 60 → 80 », un texte par critère modifié. */
export function changeLines(role: JuryRole | undefined, x: ScoreChange): string[] {
  const text = (kind: string | undefined, v: number | undefined) => (v === undefined ? '–' : kind === 'bool' ? (v === 100 ? 'Oui' : 'Non') : fmt(v));
  return [...new Set([...Object.keys(x.before), ...Object.keys(x.values)])]
    .filter((k) => x.before[k] !== x.values[k])
    .map((k) => {
      const c = role?.criteria.find((y) => y.id === k);
      return `${c?.name ?? 'Critère supprimé'} : ${text(c?.kind, x.before[k])} → ${text(c?.kind, x.values[k])}`;
    });
}
