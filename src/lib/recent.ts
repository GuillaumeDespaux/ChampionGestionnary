import type { Contest, Criterion, Score } from './types';

/** Nombre de dernières notes montrées au juge quand l'organisateur n'a rien choisi. */
export const DEFAULT_RECENT = 5;

/**
 * Dernières notes données par ce juge pour ce type de jury, la plus récente d'abord, sans celle du candidat affiché.
 * `scores` : ses propres notes seulement, un juge ne lit jamais celles des autres.
 */
export function recentScores(contest: Pick<Contest, 'recentMarks'>, scores: Score[], roleId: string, except?: string): Score[] {
  const n = Math.max(0, Math.floor(contest.recentMarks ?? DEFAULT_RECENT));
  return scores
    .filter((s) => s.roleId === roleId && s.participantId !== except)
    .sort((a, b) => b.submittedAt - a.submittedAt)
    .slice(0, n);
}

export const markText = (c: Criterion, v: number | undefined) => (v === undefined ? '–' : c.kind === 'bool' ? (v === 100 ? 'Oui' : 'Non') : String(v));

/** « Ta moyenne 72 · 80, 65, 71 », ou « Tu as mis Oui 2 fois sur 3 ». Des notes sur 100, jamais de points. null : aucune note pour ce critère. */
export function recentLine(c: Criterion, recent: Score[]): string | null {
  const values = recent.map((s) => s.values[c.id]).filter((v) => v !== undefined);
  if (!values.length) return null;
  if (c.kind === 'bool') return `Tu as mis Oui ${values.filter((v) => v === 100).length} fois sur ${values.length}`;
  return `Ta moyenne ${Math.round(values.reduce((a, v) => a + v, 0) / values.length)} · ${values.join(', ')}`;
}
