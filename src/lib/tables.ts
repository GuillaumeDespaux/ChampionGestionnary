import { keepSeats, placementKeys, type SeatInfo } from './judges';
import { byPassage, isWaiting } from './passage';
import { hasMarks } from './scoring';
import type { Contest, JuryTable, Participant } from './types';

/** Sièges de jury qui attribuent les tables. Avec une seule table, il n'y a rien à attribuer. */
export const tableSeats = (contest: Contest) => keepSeats(contest, contest.tableSeats);

/** Candidats arrivés sans table, dans l'ordre de passage. */
export const toSeat = (participants: Participant[]) => participants.filter((p) => p.status === 'arrived' && !p.tableId).sort(byPassage);

/** Tables avec leur nombre de candidats, la moins chargée d'abord (à égalité, dans l'ordre du concours). */
export function byLoad(contest: Contest, participants: Participant[]): { table: JuryTable; count: number }[] {
  return contest.tables
    .map((table) => ({ table, count: participants.filter((p) => p.tableId === table.id && p.status !== 'withdrawn').length }))
    .sort((a, b) => a.count - b.count);
}

/** Pourquoi la table de ce candidat ne change plus. null : elle peut changer. */
export function tableFixed(p: Participant, marks: { participantId: string; tableId: string }[]): string | null {
  if (p.status === 'withdrawn') return 'Ce candidat est forfait.';
  if (!isWaiting(p)) return 'Son passage a déjà commencé : vois avec l\'organisateur.';
  return hasMarks(p, marks) ? 'Un juge l\'a déjà noté à sa table : vois avec l\'organisateur.' : null;
}

/** `seat` : siège du juge qui attribue (vérifié par les règles Firestore). Absent : l'organisateur. */
export const seatPatch = (tableId: string, seat?: SeatInfo): Partial<Participant> => ({ tableId, ...(seat && { tableBy: placementKeys(seat)[0] }) });
