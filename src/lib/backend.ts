import type { AccessCode, Contest, Membership, NewContest, NewParticipant, Participant, Score } from './types';

export type Unsubscribe = () => void;

export interface ScoreFilter {
  tableId: string;
  seatId: string;
}

/**
 * Tout ce que l'app sait faire avec les données. Deux implémentations :
 *  - LocalBackend : sur l'appareil seulement (démo, hors ligne)
 *  - FirebaseBackend : Firestore, synchronisé en direct entre tous les appareils
 * Toutes les lectures sont des abonnements : l'UI se met à jour dès qu'un appareil écrit.
 */
export interface Backend {
  readonly kind: 'local' | 'firebase';

  /** Réactive les accès mémorisés sur l'appareil (au démarrage). */
  setMemberships(list: Membership[]): void;
  /** Rejoint un concours avec un code. Renvoie null si le code est inconnu. */
  join(code: string): Promise<Membership | null>;

  watchContest(id: string, cb: (contest: Contest | null) => void): Unsubscribe;
  watchParticipants(contestId: string, cb: (participants: Participant[]) => void): Unsubscribe;
  /** Organisateur : toutes les notes. Juge : seulement les siennes (filter). */
  watchScores(contestId: string, cb: (scores: Score[]) => void, filter?: ScoreFilter): Unsubscribe;
  watchCodes(contestId: string, cb: (codes: AccessCode[]) => void): Unsubscribe;

  /** Crée le concours, ses codes d'accès, et fait de cet appareil l'organisateur. */
  createContest(data: NewContest, codes: (contestId: string) => AccessCode[]): Promise<Membership>;
  updateContest(id: string, patch: Partial<Contest>): Promise<void>;
  deleteContest(id: string): Promise<void>;

  addCodes(contestId: string, codes: AccessCode[]): Promise<void>;
  deleteCode(contestId: string, code: string): Promise<void>;

  addParticipant(contestId: string, data: NewParticipant): Promise<string>;
  updateParticipant(contestId: string, id: string, patch: Partial<Participant>): Promise<void>;
  deleteParticipant(contestId: string, id: string): Promise<void>;

  submitScore(contestId: string, score: Score): Promise<void>;

  /** Nombre d'écritures gardées sur l'appareil et pas encore confirmées par le serveur. */
  watchPending(cb: (count: number) => void): Unsubscribe;

  dispose(): void;
}

export function sortParticipants(list: Participant[]): Participant[] {
  return [...list].sort((a, b) => a.bib - b.bib);
}

export function membershipFromCode(c: AccessCode): Membership {
  return { code: c.code, contestId: c.contestId, role: c.role, tableId: c.tableId, seatId: c.seatId, label: c.label };
}
