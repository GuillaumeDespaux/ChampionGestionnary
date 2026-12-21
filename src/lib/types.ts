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
  /** 'percent' (défaut) : note de 0 à 100. 'bool' : Oui/Non (Oui = 100 %, Non = 0). */
  kind?: 'percent' | 'bool';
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

export type FieldKind = 'text' | 'number' | 'list' | 'choice' | 'bool';

/** Information demandée pour chaque participant, nommée par l'organisateur (ex. Ville, Ingrédients). */
export interface ParticipantField {
  id: string;
  name: string;
  kind: FieldKind;
  /** Valeurs proposées, pour le type 'choice'. */
  options?: string[];
  required?: boolean;
  /** Affiché sur l'écran du speaker / du juge (non par défaut). */
  showToSpeaker?: boolean;
  showToJudge?: boolean;
}

/** Liste de textes pour un champ 'list', texte pour les autres ('' = non renseigné). */
export type FieldValue = string | string[];

export interface Contest {
  id: string;
  name: string;
  discipline: string;
  status: ContestStatus;
  roles: JuryRole[];
  seats: Seat[];
  tables: JuryTable[];
  /** Champs ajoutés par l'organisateur. Absent sur les anciens concours (Club et Catégorie, voir contestFields). */
  participantFields?: ParticipantField[];
  /** Message libre poussé par la régie sur l'écran speaker. */
  speakerMessage: string;
  /** La régie publie le classement au speaker (après le concours). Par défaut, le speaker ne voit aucune note. */
  resultsPublished?: boolean;
  /** Classement figé envoyé au speaker quand la régie publie (le speaker ne lit jamais les notes). */
  publishedResults?: PublishedResult[];
  /** Compte (anonyme) qui a créé le concours : sert uniquement à créer le premier accès organisateur. */
  ownerUid?: string;
  createdAt: number;
}

export interface PublishedResult {
  rank: number;
  bib: number;
  name: string;
  club: string;
  category: string;
  total: number;
}

/** Rôles d'accès. Chaque personne reçoit un code qui lui donne un seul rôle. */
export type AccessRole = 'organizer' | 'reception' | 'judge' | 'speaker' | 'public';

export const ROLE_LABELS: Record<AccessRole, string> = {
  organizer: 'Organisateur',
  reception: 'Accueil',
  judge: 'Juge',
  speaker: 'Speaker',
  public: 'Affichage public',
};

/** Code d'accès : stocké dans joinCodes/{code} (lecture d'un code précis seulement) et contests/{id}/codes/{code}. */
export interface AccessCode {
  code: string;
  contestId: string;
  role: AccessRole;
  /** Pour un juge : sa table et son siège. */
  tableId: string | null;
  seatId: string | null;
  label: string;
  createdAt: number;
}

/** Ce que l'appareil a rejoint (mémorisé sur la tablette). */
export interface Membership {
  code: string;
  contestId: string;
  role: AccessRole;
  tableId: string | null;
  seatId: string | null;
  label: string;
}

export type ParticipantStatus = 'registered' | 'arrived' | 'ongoing' | 'done' | 'withdrawn';

export interface Participant {
  id: string;
  bib: number;
  /** Nom affiché : « Prénom NOM ». */
  name: string;
  /** Absents sur les participants créés avant la séparation nom / prénom. */
  lastName?: string;
  firstName?: string;
  /** Valeurs des champs de l'organisateur (id du champ → valeur). */
  fields?: Record<string, FieldValue>;
  /** Copies des champs Club et Catégorie (la catégorie filtre le classement). */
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
export type NewParticipant = Pick<
  Participant,
  'bib' | 'name' | 'lastName' | 'firstName' | 'fields' | 'club' | 'category' | 'tableId'
>;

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

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Code de 6 caractères sans 0/O/1/I pour éviter les confusions. */
export function newCode(): string {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function scoreId(participantId: string, tableId: string, seatId: string): string {
  return `${participantId}_${tableId}_${seatId}`;
}
