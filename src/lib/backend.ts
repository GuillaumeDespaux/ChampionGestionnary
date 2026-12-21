import type { Contest, NewContest, NewParticipant, Participant, Score } from './types';

export type Unsubscribe = () => void;

/**
 * Tout ce que l'app sait faire avec les données. Deux implémentations :
 *  - LocalBackend : sur l'appareil seulement (démo, hors ligne)
 *  - FirebaseBackend : Firestore, synchronisé en direct entre tous les appareils
 * Toutes les lectures sont des abonnements : l'UI se met à jour dès qu'un appareil écrit.
 */
export interface Backend {
  readonly kind: 'local' | 'firebase';
  watchContests(cb: (contests: Contest[]) => void): Unsubscribe;
  watchContest(id: string, cb: (contest: Contest | null) => void): Unsubscribe;
  watchParticipants(contestId: string, cb: (participants: Participant[]) => void): Unsubscribe;
  watchScores(contestId: string, cb: (scores: Score[]) => void): Unsubscribe;

  createContest(data: NewContest): Promise<string>;
  updateContest(id: string, patch: Partial<Contest>): Promise<void>;
  deleteContest(id: string): Promise<void>;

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
