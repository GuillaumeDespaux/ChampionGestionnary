import { allSeats, judgeName, seatOf } from './judges';
import { ROLE_LABELS, type AccessRole, type Contest, type Membership, type OrgCall } from './types';

export const CALL_MESSAGE_MAX = 200;

/** Qui peut appeler l'organisation : toute l'équipe, sauf l'affichage public (sans personne devant) et l'organisateur lui-même. */
export const canCall = (role: AccessRole | undefined) => role === 'reception' || role === 'judge' || role === 'speaker';

/** Qui appelle et d'où, rempli tout seul : le nom et le siège d'un juge, le rôle pour les autres. */
export function callerOf(contest: Contest, access: Pick<Membership, 'role' | 'judgeId' | 'tableId' | 'seatId'>): Pick<OrgCall, 'who' | 'place'> {
  if (access.role !== 'judge') return { who: ROLE_LABELS[access.role], place: '' };
  const seat = access.judgeId
    ? seatOf(contest, access.judgeId)
    : allSeats(contest).find((s) => s.tableId === access.tableId && s.seatId === access.seatId);
  const judge = access.judgeId ? contest.judges?.find((j) => j.id === access.judgeId) : undefined;
  const written = seat && contest.tables.find((t) => t.id === seat.tableId)?.judges[seat.seatId];
  return { who: (judge && judgeName(judge)) || written || ROLE_LABELS.judge, place: seat?.label ?? 'En réserve' };
}

export type CallState = 'none' | 'waiting' | 'sent' | 'taken';

/** Où en est mon appel. `pending` : pas encore confirmé par le serveur. */
export function callState(call: OrgCall | null, pending: boolean): CallState {
  if (!call || call.closedAt) return 'none';
  if (call.takenAt) return 'taken';
  return pending ? 'waiting' : 'sent';
}

/** Appels ouverts : d'abord ceux que personne n'a pris, puis du plus ancien au plus récent. */
export const sortCalls = (calls: OrgCall[]) =>
  calls.filter((c) => !c.closedAt).sort((a, b) => Number(!!a.takenAt) - Number(!!b.takenAt) || a.at - b.at);

/** Un appel précis : la même tablette peut appeler plusieurs fois dans la journée. */
export const callKey = (c: Pick<OrgCall, 'uid' | 'at'>) => `${c.uid}_${c.at}`;

/** « Fanny FOUR · Table 1 · J Fabrication · Tablette 3 ». Le rôle est ajouté quand le nom ne le dit pas. */
export const callFrom = (c: OrgCall) =>
  [c.who, c.who !== ROLE_LABELS[c.role] && ROLE_LABELS[c.role], c.place, c.device && `Tablette ${c.device}`].filter(Boolean).join(' · ');

export function sinceText(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return "à l'instant";
  return min < 60 ? `il y a ${min} min` : `il y a ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

export const callTime = (at: number) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
