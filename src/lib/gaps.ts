import { countsFor } from './phases';
import { roleMax, scorePoints } from './scoring';
import type { Contest, Participant, Score } from './types';

/** Écart (sur 100) à partir duquel l'organisateur est prévenu, sauf réglage contraire. */
export const DEFAULT_GAP = 25;

export interface JudgeGap {
  /** Change si une note change : une alerte déjà vue revient alors. */
  key: string;
  participant: Participant;
  roleName: string;
  /** Écart du juge le plus éloigné, sur 100. */
  gap: number;
  /** Le juge éloigné des autres. null avec deux juges : on ne peut pas dire lequel. */
  judge: string | null;
  marks: { judge: string; value: number }[];
}

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Juges du même type qui notent un même candidat très différemment. Chaque juge est comparé à la médiane des autres.
 * Pour l'organisateur seulement : un juge ne doit pas être influencé par les notes des autres.
 */
export function judgeGaps(contest: Contest, participants: Participant[], scores: Score[]): JudgeGap[] {
  const limit = contest.gapAlert ?? DEFAULT_GAP;
  if (!limit) return [];
  const out: JudgeGap[] = [];
  for (const p of participants) {
    if (p.status === 'withdrawn') continue;
    for (const role of contest.roles) {
      const max = roleMax(role);
      const mine = scores.filter((s) => countsFor(contest, s, p) && s.roleId === role.id);
      if (mine.length < 2 || !max) continue;
      const marks = mine.map((s) => ({ judge: s.judgeName || 'Juge', value: Math.round((scorePoints(contest, s) / max) * 1000) / 10 }));
      const far = marks.map((m, i) => Math.abs(m.value - median(marks.filter((_, j) => j !== i).map((x) => x.value))));
      const gap = Math.max(...far);
      if (gap < limit) continue;
      out.push({
        key: `${p.id}|${role.id}|${marks.map((m) => m.value).join(',')}`,
        participant: p,
        roleName: role.name,
        gap: Math.round(gap),
        judge: marks.length > 2 ? marks[far.indexOf(gap)].judge : null,
        marks,
      });
    }
  }
  return out.sort((a, b) => b.gap - a.gap);
}
