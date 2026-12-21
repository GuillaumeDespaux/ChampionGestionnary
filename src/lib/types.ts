export type ContestStatus = 'draft' | 'live' | 'finished';

/**
 * Un critère final (une ligne de la grille). Le juge saisit une note sur 100 (%),
 * convertie en points : points = note% × max / 100. Ex. 80 % de Rondeur (30 pts) = 24 pts.
 */
export interface Criterion {
  id: string;
  /** Catégorie de la grille (ex. « Hygiène », « Cuisson »). */
  group: string;
  /** Libellé (ex. « Lavage de main », « Cuisson · Dessus »). */
  name: string;
  /** Points max de ce critère. */
  max: number;
}

/** Un type de jury (ex. J Fab, J Pizza, J Cuisine) avec sa propre grille. */
export interface JuryRole {
  id: string;
  name: string;
  criteria: Criterion[];
}

/**
 * Un siège de juge. Toutes les tables ont la même composition (mêmes sièges, mêmes rôles),
 * seuls les noms des juges changent. Ex. [Fab, Pizza, Cuisine, Cuisine].
 */
export interface Seat {
  id: string;
  roleId: string;
}

export interface JuryTable {
  id: string;
  name: string;
  /** Nom du juge par siège (seatId → nom). */
  judges: Record<string, string>;
}

export interface Contest {
  id: string;
  name: string;
  discipline: string;
  status: ContestStatus;
  roles: JuryRole[];
  seats: Seat[];
  tables: JuryTable[];
  /** Message libre poussé par la régie sur l'écran speaker. */
  speakerMessage: string;
  /** La régie publie le classement au speaker (après le concours). Par défaut, le speaker ne voit aucune note. */
  resultsPublished?: boolean;
  createdAt: number;
}

export type ParticipantStatus = 'registered' | 'arrived' | 'ongoing' | 'done' | 'withdrawn';

export interface Participant {
  id: string;
  bib: number;
  name: string;
  club: string;
  category: string;
  status: ParticipantStatus;
  /** Table de jury qui note ce participant (null = pas encore assigné). */
  tableId: string | null;
  arrivedAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
}

export interface Score {
  /** `${participantId}_${tableId}_${seatId}` : une seule note par juge et par participant. */
  id: string;
  participantId: string;
  tableId: string;
  seatId: string;
  roleId: string;
  judgeName: string;
  /** criterionId → note sur 100. */
  values: Record<string, number>;
  /** Total en points (somme des note% × max / 100). */
  points: number;
  submittedAt: number;
}

export type NewContest = Omit<Contest, 'id' | 'createdAt'>;
export type NewParticipant = Pick<Participant, 'bib' | 'name' | 'club' | 'category' | 'tableId'>;

export const STATUS_LABELS: Record<ParticipantStatus, string> = {
  registered: 'Inscrit',
  arrived: 'Arrivé',
  ongoing: 'En cours',
  done: 'Terminé',
  withdrawn: 'Forfait',
};

export const CONTEST_STATUS_LABELS: Record<ContestStatus, string> = {
  draft: 'Préparation',
  live: 'En direct',
  finished: 'Terminé',
};

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function scoreId(participantId: string, tableId: string, seatId: string): string {
  return `${participantId}_${tableId}_${seatId}`;
}
