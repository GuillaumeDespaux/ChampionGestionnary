import { keepSeats, placementKeys, type SeatInfo } from './judges';
import { byPassage, inPrep, isWaiting } from './passage';
import { hasPrep, hasTasting, placeOf, tastingTables } from './phases';
import { hasMarks } from './scoring';
import type { Contest, JuryTable, Participant } from './types';

/** Sièges de jury qui attribuent les tables. Avec une seule table, il n'y a rien à attribuer. */
export const tableSeats = (contest: Contest) => keepSeats(contest, contest.tableSeats);

const several = (contest: Contest) => contest.tables.length > 1;
/** Il faut choisir la table de dégustation du candidat. */
export const picksTaste = (contest: Contest) => hasTasting(contest) && tastingTables(contest).length > 1;
/** Il y a une table à donner : plusieurs postes, ou plusieurs tables de dégustation. */
export const givesTables = (contest: Contest) => several(contest) || picksTaste(contest);

const tasteMissing = (contest: Contest, p: Participant) => picksTaste(contest) && !placeOf(contest, 'tasting', p);

/** Candidats à placer, dans l'ordre de passage : arrivés (en préparation, s'il y en a une) sans poste, ou sans table de dégustation, même déjà en piste. */
export const toSeat = (contest: Contest, participants: Participant[]) =>
  participants
    .filter((p) =>
      isWaiting(p)
        ? (hasPrep(contest) ? inPrep(p) : p.status === 'arrived') && ((several(contest) && !p.tableId) || tasteMissing(contest, p))
        : p.status !== 'withdrawn' && tasteMissing(contest, p),
    )
    .sort(byPassage);

type Load = { table: JuryTable; count: number }[];
const loadOf = (tables: JuryTable[], placed: (string | null | undefined)[]): Load =>
  tables.map((table) => ({ table, count: placed.filter((x) => x === table.id).length })).sort((a, b) => a.count - b.count);

/** Tables avec leur nombre de candidats, la moins chargée d'abord (à égalité, dans l'ordre du concours). */
export const byLoad = (contest: Contest, participants: Participant[]): Load =>
  loadOf(contest.tables, participants.filter((p) => p.status !== 'withdrawn').map((p) => p.tableId));
export const byTasteLoad = (contest: Contest, participants: Participant[]): Load =>
  loadOf(tastingTables(contest), participants.filter((p) => p.status !== 'withdrawn').map((p) => p.tasteId));

type Marks = { participantId: string; tableId: string }[];

/** Pourquoi la table de ce candidat ne change plus. null : elle peut changer. */
export function tableFixed(p: Participant, marks: Marks): string | null {
  if (p.status === 'withdrawn') return 'Ce candidat est forfait.';
  if (!isWaiting(p)) return 'Son passage a déjà commencé : vois avec l\'organisateur.';
  return hasMarks(p, marks) ? 'Un juge l\'a déjà noté à sa table : vois avec l\'organisateur.' : null;
}

/** La table de dégustation peut changer jusqu'à la première note de dégustation, même en plein passage. */
export function tasteFixed(p: Participant, marks: Marks): string | null {
  if (p.status === 'withdrawn') return 'Ce candidat est forfait.';
  return marks.some((m) => m.participantId === p.id && !!p.tasteId && m.tableId === p.tasteId) ? 'La dégustation a commencé : sa table de dégustation ne change plus.' : null;
}

/** `seat` : siège du juge qui attribue (vérifié par les règles Firestore). Absent : l'organisateur. */
export const seatPatch = (to: Partial<Pick<Participant, 'tableId' | 'tasteId'>>, seat?: SeatInfo): Partial<Participant> => ({
  ...to,
  ...(seat && { tableBy: placementKeys(seat)[0] }),
});
