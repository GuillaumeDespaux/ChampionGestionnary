import type { AccessCode, AccessRole, Contest } from './types';
import { newCode } from './types';

/** Codes attendus pour un concours : 1 organisateur, 1 accueil, 1 speaker, 1 affichage public, 1 par siège de juge et par table. */
export function expectedCodes(contest: Pick<Contest, 'id' | 'tables' | 'seats' | 'roles'>): Omit<AccessCode, 'code' | 'createdAt'>[] {
  const base = (role: AccessRole, label: string) => ({ contestId: contest.id, role, tableId: null, seatId: null, label });
  const judges = contest.tables.flatMap((t) =>
    contest.seats.map((s, i) => ({
      contestId: contest.id,
      role: 'judge' as const,
      tableId: t.id,
      seatId: s.id,
      label: `${t.name} · ${contest.roles.find((r) => r.id === s.roleId)?.name ?? 'Juge'} · ${t.judges[s.id] || `siège ${i + 1}`}`,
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

const key = (c: Pick<AccessCode, 'role' | 'tableId' | 'seatId'>) => `${c.role}|${c.tableId ?? ''}|${c.seatId ?? ''}`;

/** Les codes manquants (nouvelle table, nouveau siège…) à créer. */
export function missingCodes(contest: Pick<Contest, 'id' | 'tables' | 'seats' | 'roles'>, existing: AccessCode[]): AccessCode[] {
  const have = new Set(existing.map(key));
  return expectedCodes(contest)
    .filter((c) => !have.has(key(c)))
    .map((c) => ({ ...c, code: newCode(), createdAt: Date.now() }));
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
