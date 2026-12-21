import { judgeName } from './judges';
import type { AccessCode, AccessRole, Contest } from './types';
import { newCode } from './types';

type CodeSource = Pick<Contest, 'id' | 'tables' | 'seats' | 'roles' | 'judges'>;

/** Codes attendus : 1 organisateur, 1 accueil, 1 speaker, 1 affichage public, et 1 par juge (ou par siège pour un ancien concours). */
export function expectedCodes(contest: CodeSource): Omit<AccessCode, 'code' | 'createdAt'>[] {
  const base = (role: AccessRole, label: string) => ({ contestId: contest.id, role, judgeId: null, tableId: null, seatId: null, label });
  const roleName = (id: string) => contest.roles.find((r) => r.id === id)?.name ?? 'Juge';
  const judges = contest.judges
    ? contest.judges.map((j) => ({ ...base('judge', judgeName(j)), judgeId: j.id }))
    : contest.tables.flatMap((t) =>
        contest.seats.map((s, i) => ({
          ...base('judge', `${t.name} · ${roleName(s.roleId)} · ${t.judges[s.id] || `siège ${i + 1}`}`),
          tableId: t.id,
          seatId: s.id,
        })),
      );
  return [
    base('organizer', 'Organisateur'),
    base('reception', 'Accueil'),
    base('speaker', 'Speaker'),
    base('public', 'Affichage public'),
    ...judges,
  ];
}

const key = (c: Pick<AccessCode, 'role' | 'judgeId' | 'tableId' | 'seatId'>) =>
  [c.role, c.judgeId, c.tableId, c.seatId].map((x) => x ?? '').join('|');

/** Les codes manquants (nouvelle table, nouveau siège…) à créer. */
export function missingCodes(contest: CodeSource, existing: AccessCode[]): AccessCode[] {
  const have = new Set(existing.map(key));
  return expectedCodes(contest)
    .filter((c) => !have.has(key(c)))
    .map((c) => ({ ...c, code: newCode(), createdAt: Date.now() }));
}

/** Codes de juge devenus inutiles (juge, siège ou table supprimé, ancien code par siège). */
export function staleCodes(contest: CodeSource, existing: AccessCode[]): AccessCode[] {
  const want = new Set(expectedCodes(contest).map(key));
  return existing.filter((c) => c.role === 'judge' && !want.has(key(c)));
}

/** Écran d'arrivée d'un rôle. */
export function homeRoute(contestId: string, role: AccessRole): string {
  switch (role) {
    case 'organizer':
      return `/contest/${contestId}`;
    case 'reception':
      return `/contest/${contestId}/participants`;
    case 'judge':
      return `/contest/${contestId}/judge`;
    case 'speaker':
      return `/contest/${contestId}/speaker`;
    case 'public':
      return `/contest/${contestId}/public`;
  }
}
