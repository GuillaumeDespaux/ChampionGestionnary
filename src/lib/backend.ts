import type {
  AccessCode,
  BlockedDevice,
  Contest,
  Device,
  Membership,
  NewContest,
  NewParticipant,
  Participant,
  OrgCall,
  Penalty,
  PlacementChange,
  Score,
  ScoreChange,
  MarksReset,
  ScoredMark,
} from './types';
import { byPassage } from './passage';
import { ACCESS_ORDER } from './types';

export type Unsubscribe = () => void;

/** Notes d'un siège (organisateur, anciens codes) ou notes d'un juge (badge personnel). */
export type ScoreFilter = { tableId: string; seatId: string } | { judgeId: string };

/** 'connecting' : pas encore de réponse du serveur depuis l'ouverture de l'app. */
export type Connection = 'online' | 'connecting' | 'offline';

export interface BackendEvents {
  /** L'organisateur a déconnecté cet appareil (ou son code n'est plus valable). */
  accessLost: (contestId: string) => void;
  /** Le serveur a refusé une note : elle n'est pas enregistrée. */
  scoreRejected: (score: Score) => void;
  /** Le serveur a refusé un appel à l'organisation. */
  callRejected(): void;
}

/**
 * Tout ce que l'app sait faire avec les données. Deux implémentations :
 *  - LocalBackend : sur l'appareil seulement (démo, hors ligne)
 *  - FirebaseBackend : Firestore, synchronisé en direct entre tous les appareils
 * Toutes les lectures sont des abonnements : l'UI se met à jour dès qu'un appareil écrit.
 */
export interface Backend {
  readonly kind: 'local' | 'firebase';

  /** La tablette a changé de numéro : le dire aux organisateurs. */
  deviceRenamed(): void;
  setEvents(events: BackendEvents): void;
  /** Accès mémorisés sur l'appareil. Au démarrage, puis à chaque ajout ou retrait. Renvoie la liste à mémoriser. */
  setMemberships(list: Membership[]): Promise<Membership[]>;
  /** Rejoint un concours avec un code. Renvoie null si le code est inconnu. */
  join(code: string): Promise<Membership | null>;

  watchContest(id: string, cb: (contest: Contest | null) => void): Unsubscribe;
  watchParticipants(contestId: string, cb: (participants: Participant[]) => void): Unsubscribe;
  /** Organisateur : toutes les notes. Juge : seulement les siennes (filter). */
  watchScores(contestId: string, cb: (scores: Score[]) => void, filter?: ScoreFilter): Unsubscribe;
  /** Sièges qui ont déjà noté, sans les notes. */
  watchScored(contestId: string, cb: (marks: ScoredMark[]) => void): Unsubscribe;
  watchCodes(contestId: string, cb: (codes: AccessCode[]) => void): Unsubscribe;

  /** Cet appareil a-t-il le droit de créer un concours ? (toujours oui en démo) */
  isCreator(): Promise<boolean>;
  /** Enregistre le code créateur pour cet appareil. false = code refusé. */
  becomeCreator(code: string): Promise<boolean>;

  /** Crée le concours, ses codes d'accès, et fait de cet appareil l'organisateur. */
  createContest(data: NewContest, codes: (contestId: string) => AccessCode[]): Promise<Membership>;
  updateContest(id: string, patch: Partial<Contest>): Promise<void>;
  deleteContest(id: string): Promise<void>;

  addCodes(contestId: string, codes: AccessCode[]): Promise<void>;
  /** Supprime le code et déconnecte les appareils qui l'utilisent. */
  deleteCode(contestId: string, code: string): Promise<void>;

  /** Change les placements et ajoute les lignes d'historique, en une seule fois. */
  changePlacements(contestId: string, patch: Partial<Contest>, log: PlacementChange[]): Promise<void>;
  watchPlacementLog(contestId: string, cb: (log: PlacementChange[]) => void): Unsubscribe;

  /** Identifiant de cet appareil sur le serveur (null en démo). */
  deviceUid(): string | null;
  watchDevices(contestId: string, cb: (devices: Device[]) => void): Unsubscribe;
  watchBlocked(contestId: string, cb: (devices: BlockedDevice[]) => void): Unsubscribe;
  /** Déconnecte des appareils. `block` : ils ne pourront plus revenir, même avec un code. */
  disconnect(contestId: string, devices: Device[], block?: BlockedDevice): Promise<void>;
  unblock(contestId: string, uid: string): Promise<void>;

  /** `arrived` : retardataire ajouté par l'accueil, déjà là. */
  addParticipant(contestId: string, data: NewParticipant, arrived?: boolean): Promise<string>;
  updateParticipant(contestId: string, id: string, patch: Partial<Participant>): Promise<void>;
  /** Plusieurs fiches en une seule fois (ordre de passage). */
  updateParticipants(contestId: string, changes: { id: string; patch: Partial<Participant> }[]): Promise<void>;
  /** Efface la fiche, ses notes et ses pénalités, et garde la ligne d'historique (`reset.deleted`). */
  deleteParticipant(contestId: string, reset: MarksReset, scoredIds: string[]): Promise<void>;
  /** Efface pour de bon l'historique (suppressions, remises à zéro, corrections) de participants déjà supprimés. Avec le réseau seulement. */
  eraseDeleted(contestId: string, participantIds: string[]): Promise<void>;

  /** Pénalités et disqualifications : organisateur seulement. */
  /** judgeId : seulement les pénalités données par ce juge. */
  watchPenalties(contestId: string, cb: (penalties: Penalty[]) => void, judgeId?: string): Unsubscribe;
  savePenalty(contestId: string, penalty: Penalty): Promise<void>;
  deletePenalty(contestId: string, id: string): Promise<void>;

  /** `change` : ligne d'historique si la note existait déjà. */
  submitScore(contestId: string, score: Score, change?: ScoreChange | null): Promise<void>;
  /** Historique des corrections : organisateur seulement. */
  watchScoreLog(contestId: string, cb: (changes: ScoreChange[]) => void): Unsubscribe;

  /** Efface les notes (et ce que `reset` contient), garde l'historique et modifie la fiche, en une seule fois. */
  resetMarks(contestId: string, reset: MarksReset, scoredIds: string[], patch: Partial<Participant>): Promise<void>;
  /** Organisateur seulement. */
  watchResets(contestId: string, cb: (resets: MarksReset[]) => void): Unsubscribe;

  /** Mon appel à l'organisation (null : aucun). `pending` : pas encore confirmé par le serveur. */
  watchMyCall(contestId: string, cb: (call: OrgCall | null, pending: boolean) => void): Unsubscribe;
  sendCall(contestId: string, call: Omit<OrgCall, 'uid'>): Promise<void>;
  cancelCall(contestId: string): Promise<void>;
  /** Appels ouverts, puis historique : organisateur seulement. */
  watchCalls(contestId: string, cb: (calls: OrgCall[]) => void): Unsubscribe;
  watchCallLog(contestId: string, cb: (calls: OrgCall[]) => void): Unsubscribe;
  takeCall(contestId: string, call: OrgCall, at: number, by: string): Promise<void>;
  /** Termine l'appel et le garde dans l'historique. */
  closeCall(contestId: string, call: OrgCall, at: number): Promise<void>;

  /** Nombre d'écritures gardées sur l'appareil et pas encore confirmées par le serveur. */
  watchPending(cb: (count: number) => void): Unsubscribe;

  /** Le serveur répond-il vraiment ? (Wi-Fi coupé, ou Wi-Fi sans Internet = 'offline'.) */
  watchConnection(cb: (state: Connection) => void): Unsubscribe;

  dispose(): void;
}

export function sortParticipants(list: Participant[]): Participant[] {
  return [...list].sort(byPassage);
}

export function membershipFromCode(c: AccessCode): Membership {
  return { code: c.code, contestId: c.contestId, role: c.role, judgeId: c.judgeId ?? null, tableId: c.tableId, seatId: c.seatId, label: c.label };
}

/** Un appareil n'a qu'un rôle par concours côté serveur : le plus fort de ses accès. */
export function strongest(list: Membership[], contestId: string): Membership | undefined {
  return list
    .filter((m) => m.contestId === contestId)
    .sort((a, b) => ACCESS_ORDER.indexOf(a.role) - ACCESS_ORDER.indexOf(b.role))[0];
}
