export type ContestStatus = 'draft' | 'live' | 'finished';

/**
 * Un critère final (une ligne de la grille). Le juge saisit une note sur 100 (%),
 * convertie en points : points = note% × max / 100. Ex. 80 % de Rondeur (30 pts) = 24 pts.
 */
export interface Criterion {
  id: string;
  /** Catégorie de la grille (ex. « Cuisson », « Cuisson › Bords »), vide si aucune. */
  group: string;
  /** Libellé (ex. « Lavage de main », « Dessus »). */
  name: string;
  /** Points max de ce critère. */
  max: number;
  /** 'percent' (défaut) : note de 0 à 100. 'bool' : Oui/Non (Oui = 100 %, Non = 0). */
  kind?: 'percent' | 'bool';
}

/**
 * Une ligne du barème en arbre. Avec des enfants : un titre, jamais noté.
 * Sans enfant : noté par le juge, quel que soit son niveau. `weight` : part en % du niveau juste au-dessus (mode pourcentages).
 */
export interface GridNode {
  id: string;
  name: string;
  weight?: number;
  max?: number;
  kind?: 'percent' | 'bool';
  /** Jamais vide : une catégorie qui perd son dernier sous-critère redevient notée. */
  children?: GridNode[];
}

/** Un type de jury (ex. J Fab, J Pizza, J Cuisine) avec sa propre grille. */
export interface JuryRole {
  id: string;
  name: string;
  /** Critères notés, à plat, avec leurs points : calculés depuis `tree` à l'enregistrement (voir grid.ts). */
  criteria: Criterion[];
  /** Barème en arbre. Absent sur les anciens concours. */
  tree?: GridNode[];
  /** Part du concours en %, en mode pourcentages. */
  weight?: number;
}

/**
 * Un siège de juge. Toutes les tables ont la même composition (mêmes sièges, mêmes rôles),
 * seuls les noms des juges changent. Ex. [Fab, Pizza, Cuisine, Cuisine].
 */
export interface Seat {
  id: string;
  roleId: string;
}

/**
 * Un juge itinérant : il n'est pas assis à une table, il passe de l'une à l'autre. Leur nombre ne dépend pas du nombre de tables.
 * Sa note est rangée à la table du candidat ; il est donc placé sur « tableId|id » pour chacune de ses tables.
 */
export interface RoamingSeat {
  id: string;
  roleId: string;
  /** Tables qu'il suit. Vide : toutes. */
  tableIds: string[];
}

/** Une étape du parcours d'un candidat. L'ordre de la liste est celui du concours, choisi par l'organisateur. */
export interface Step {
  id: string;
  name: string;
  /** L'étape du chrono principal : il y en a une, et une seule. */
  clock?: boolean;
  /** Types de jury qui notent à cette étape, en même temps. Un type n'est que dans une étape. */
  roleIds: string[];
  /** Après le chrono : aux tables à part (tastingTables), pas à la table du passage. */
  apart?: boolean;
  /** L'étape suivante s'ouvre quand un juge de `nextSeats` (ou l'organisateur) le décide, et non dès la dernière note. */
  manual?: boolean;
  nextSeats?: string[];
  /** Chronos en plus du chrono principal, l'un après l'autre. À l'étape du chrono principal, ils passent avant lui. */
  timers?: StepTimer[];
}

/** Un chrono en plus (ex. « Installation », 3 min) : son nom, son temps limite (0 : aucun), les points retirés, et les sièges qui le lancent et l'arrêtent. */
export interface StepTimer {
  id: string;
  name: string;
  limitMin: number;
  points: number;
  perMinute: boolean;
  seats: string[];
}
export type TimerKey = `timer_${string}`;
export interface TimerRun {
  startedAt: number;
  endedAt: number | null;
}

/** Moment d'une étape : avant le chrono, pendant, ou après l'arrêt. */
export type JuryPhase = 'prep' | 'live' | 'tasting';

/** Un juge du concours. Sans siège (voir Contest.placements), il est en réserve. */
export interface JudgePerson {
  id: string;
  firstName: string;
  lastName: string;
  /** Types de jury qu'il peut tenir (spécialités). */
  roleIds: string[];
}

export interface JuryTable {
  id: string;
  name: string;
  /** Ancien fonctionnement (codes par siège) : nom du juge par siège (seatId → nom). */
  judges: Record<string, string>;
}

export type FieldKind = 'text' | 'number' | 'list' | 'choice' | 'bool' | 'icon';

/** Information demandée pour chaque participant, nommée par l'organisateur (ex. Ville, Ingrédients). */
export interface ParticipantField {
  id: string;
  name: string;
  kind: FieldKind;
  /** Valeurs proposées, pour le type 'choice'. */
  options?: string[];
  /** Icône affichée quand c'est oui, pour le type 'icon' (voir FIELD_ICONS). */
  icon?: string;
  /**
   * Type 'list' seulement : chaque élément a une quantité, dans cette unité (« Tomate 120 g »).
   * Le champ reste une liste : une ancienne version de l'app affiche les noms, sans les quantités.
   */
  unit?: string;
  quantityToSpeaker?: boolean;
  quantityToJudge?: boolean;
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
  /** Barème saisi en points (défaut) ou en pourcentages du niveau au-dessus. */
  weighting?: 'points' | 'percent';
  /** Total du classement en mode pourcentages (ex. 100 ou 1000). */
  totalPoints?: number;
  seats: Seat[];
  tables: JuryTable[];
  /** Juges itinérants, en plus des sièges de chaque table. Un type de jury est soit assis, soit itinérant. */
  roaming?: RoamingSeat[];
  /** Types de jury itinérants où une seule note par candidat suffit : les juges se partagent les candidats. */
  sharedRoleIds?: string[];
  /** Parcours du candidat, dans l'ordre. Absent : une seule étape, le passage. */
  steps?: Step[];
  /** Résumé des étapes pour les règles Firestore (voir flowOf) : rang de l'étape de chaque type de jury, et sièges qui ouvrent la suite à la main. */
  flow?: { clock: number; last: number; roles: Record<string, number>; manual: Record<string, string[]>; timers?: Record<string, { step: number; seats: string[] }> };
  /** Tables à part de celles où l'on cuisine, pour les étapes `apart`. */
  tastingTables?: JuryTable[];
  /** Champs ajoutés par l'organisateur. Absent sur les anciens concours (Club et Catégorie, voir contestFields). */
  participantFields?: ParticipantField[];
  /** Départage des égalités, dans l'ordre : « role:<id> » (type de jury) ou « crit:<id> » (critère). */
  tieBreak?: string[];
  /** Écart entre juges (sur 100) qui prévient l'organisateur. 0 : jamais. */
  gapAlert?: number;
  /** Nombre de ses dernières notes qu'un juge revoit en notant (5 par défaut). 0 : aucune. */
  recentMarks?: number;
  /** Notes rouvertes par l'organisateur (clé : id de la note), modifiables même après la publication. */
  reopened?: Record<string, boolean>;
  /** Temps limite d'un passage et points retirés s'il est dépassé (une fois, ou par minute commencée). */
  timing?: { limitMin: number; points: number; perMinute: boolean };
  /** Autres pénalités proposées à l'organisateur (retard, règle non respectée…). */
  penaltyTypes?: PenaltyType[];
  /** Qui peut appliquer chaque pénalité, en plus de l'organisateur : id du type (ou « dq », « temps ») → sièges, et points vérifiés par les règles. */
  penaltyRights?: Record<string, { seats: string[]; points: number }>;
  /** false : un passage ne se termine pas tout seul quand tous les juges ont noté. */
  autoEnd?: boolean;
  /** Sièges dont le juge lance et arrête le chrono, à sa table (id du siège, ou du juge itinérant). Vide : l'organisateur seulement. */
  clockSeats?: string[];
  /** Sièges dont le juge attribue les tables aux candidats, toutes tables confondues. Vide : l'organisateur seulement. */
  tableSeats?: string[];
  /** Version minimale de l'app demandée par l'organisateur : les tablettes plus anciennes sont prévenues. */
  minVersion?: string;
  /** Message libre poussé par la régie sur l'écran speaker. */
  speakerMessage: string;
  /** Liste des juges. Absente sur les anciens concours, où le code est lié au siège. */
  judges?: JudgePerson[];
  /** Qui est assis où : « tableId|seatId » → id du juge. Les règles Firestore s'en servent. */
  placements?: Record<string, string>;
  /** Juges déjà passés par un siège : leurs notes en attente d'envoi restent acceptées après un remplacement. */
  pastPlacements?: Record<string, string[]>;
  /** La régie publie le classement au speaker (après le concours). Par défaut, le speaker ne voit aucune note. */
  resultsPublished?: boolean;
  /** Classement figé envoyé au speaker quand la régie publie (le speaker ne lit jamais les notes). */
  publishedResults?: PublishedResult[];
  /** Compte (anonyme) qui a créé le concours : sert uniquement à créer le premier accès organisateur. */
  ownerUid?: string;
  createdAt: number;
}

export interface PenaltyType {
  id: string;
  name: string;
  points: number;
}

/**
 * Décision sur un candidat (contests/{id}/penalties/{id}), ou pénalité donnée par un juge autorisé.
 * L'organisateur lit tout, un juge seulement les siennes.
 * Le dépassement de temps n'est pas enregistré : il se calcule d'après le chrono. On garde seulement
 * la décision de l'annuler (timeWaived) ou de le compter après une fin automatique (timeCounted).
 */
export interface Penalty {
  id: string;
  participantId: string;
  kind: 'points' | 'disqualified' | 'timeWaived' | 'timeCounted';
  /** Donnée par un juge : type, siège et nom. Absents : l'organisateur. */
  typeId?: string;
  seatId?: string;
  judgeId?: string;
  judgeName?: string;
  name: string;
  points: number;
  reason: string;
  at: number;
}

/** Correction d'une note déjà envoyée (contests/{id}/scoreLog/{id}) : jamais modifiée, lisible par l'organisateur seulement. */
export interface ScoreChange {
  id: string;
  scoreId: string;
  participantId: string;
  tableId: string;
  seatId: string;
  /** Le juge à qui appartient la note. */
  judgeId: string | null;
  judgeName: string;
  /** Qui a corrigé. */
  by: 'judge' | 'organizer';
  at: number;
  before: Record<string, number>;
  values: Record<string, number>;
  round?: number;
}

/** Remise à zéro des notes d'un candidat, ou suppression du participant (contests/{id}/resets/{id}), avec tout ce qui a été effacé. Organisateur seulement, jamais modifiée. */
export interface MarksReset {
  id: string;
  participantId: string;
  /** Appareil de l'organisateur. */
  uid: string | null;
  device: string;
  at: number;
  reason: string;
  marks: Score[];
  penalties: Penalty[];
  /** null : le chrono a été gardé. */
  clock: Pick<Participant, 'startedAt' | 'endedAt'> | null;
  /** Chronos en plus effacés avec lui : id → départ et arrêt. */
  timers?: Record<string, TimerRun>;
  /** Le participant a été supprimé, pas seulement ses notes. */
  deleted?: { bib: number; name: string };
}

/** Une ligne de l'historique des placements (visible par l'organisateur seulement). */
export interface PlacementChange {
  id: string;
  at: number;
  /** Textes figés au moment du changement. */
  seat: string;
  from: string;
  to: string;
  reason: string;
}

/** Un appareil connecté au concours (contests/{id}/members/{uid}). */
export interface Device {
  uid: string;
  role: AccessRole;
  code: string;
  judgeId: string | null;
  /** Numéro ou nom donné à la tablette. */
  device: string;
  /** Version de l'app sur cette tablette (absente avant la 1.1.0). */
  version?: string;
  joinedAt: number;
  lastSeenAt: number;
}

export interface BlockedDevice {
  uid: string;
  device: string;
  label: string;
  at: number;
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

/** Du rôle le plus fort au plus faible. */
export const ACCESS_ORDER: AccessRole[] = ['organizer', 'reception', 'judge', 'speaker', 'public'];

export const ROLE_LABELS: Record<AccessRole, string> = {
  organizer: 'Organisateur',
  reception: 'Accueil',
  judge: 'Juge',
  speaker: 'Speaker',
  public: 'Affichage public',
};

/** Appel à l'organisation : contests/{id}/calls/{uid}, un seul à la fois par appareil. Terminé, il est copié dans contests/{id}/callLog/{uid_at}. */
export interface OrgCall {
  uid: string;
  /** Heure de l'appel, qui l'identifie aussi : une réponse en retard ne touche pas l'appel suivant. */
  at: number;
  role: AccessRole;
  /** Nom du juge, sinon le rôle. */
  who: string;
  /** Siège du juge au moment de l'appel. */
  place: string;
  /** Numéro de la tablette. */
  device: string;
  message: string;
  takenAt: number | null;
  /** Numéro de la tablette de l'organisateur qui s'en occupe. */
  takenBy: string;
  closedAt: number | null;
}

/** Code d'accès : stocké dans joinCodes/{code} (lecture d'un code précis seulement) et contests/{id}/codes/{code}. */
export interface AccessCode {
  code: string;
  contestId: string;
  role: AccessRole;
  /** Badge personnel d'un juge. Son siège vient de Contest.placements. */
  judgeId?: string | null;
  /** Ancien code de juge, lié à un siège. */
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
  judgeId?: string | null;
  tableId: string | null;
  seatId: string | null;
  label: string;
  /** Compte Firebase de l'appareil au moment de l'inscription. */
  uid?: string;
}

export type ParticipantStatus = 'registered' | 'arrived' | 'ongoing' | 'done' | 'withdrawn';

export type Quantities = Record<string, Record<string, string>>;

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
  /** Quantités des listes : id du champ → nom de l'élément (voir quantityKey) → quantité saisie. */
  quantities?: Quantities;
  /** Copies des champs Club et Catégorie (la catégorie filtre le classement). */
  club: string;
  category: string;
  status: ParticipantStatus;
  /** Table de jury qui note ce participant (null = pas encore assigné). */
  tableId: string | null;
  /** Table à part choisie, s'il y en a plusieurs. */
  tasteId?: string | null;
  arrivedAt: number | null;
  /** Entré dans la première étape, avant le chrono (il reste « arrivé » jusqu'au chrono), et siège du juge qui l'a fait entrer. */
  prepAt?: number | null;
  prepSeat?: string;
  /** Rang de l'étape ouverte avant ou après le chrono (voir currentStep), et « tableId|seatId » du juge qui l'a ouverte à la main. */
  step?: number;
  stepBy?: string;
  startedAt: number | null;
  endedAt: number | null;
  /** Rang dans l'ordre de passage choisi à la main. Absent : ordre des numéros. */
  order?: number;
  /** Terminé tout seul quand tous les juges ont noté : l'heure de fin n'est pas celle du chrono. */
  autoEnded?: boolean;
  /** Siège du juge qui a touché le chrono en dernier. Les règles Firestore vérifient qu'il y est placé. */
  clockSeat?: string | null;
  /** Chronos en plus (voir timers.ts), un champ par chrono, et « id du chrono|siège » du dernier qui en a touché un (siège vide : l'organisateur). */
  [timer: TimerKey]: TimerRun | null | undefined;
  timerBy?: string;
  /** « tableId|seatId » du juge qui a attribué la table. Les règles Firestore vérifient qu'il y est placé. */
  tableBy?: string;
  /** La fin a été annulée : ne pas terminer tout seul. */
  noAutoEnd?: boolean;
  /** Nombre de remises à zéro de ses notes. Une note d'un tour précédent, encore en attente sur une tablette, est refusée. */
  markRound?: number;
  /** Arrivées annulées (touche par erreur) : heure et tablette. On ne fait qu'ajouter à la fin. */
  arrivalUndos?: { at: number; device: string }[];
  /** État avant le forfait, pour pouvoir l'annuler. */
  previousStatus?: ParticipantStatus;
}

export interface Score {
  /** `${participantId}_${tableId}_${seatId}` : une seule note par juge et par participant. */
  id: string;
  participantId: string;
  tableId: string;
  seatId: string;
  roleId: string;
  /** Auteur de la note : lui seul peut la relire et la corriger. */
  judgeId?: string | null;
  judgeName: string;
  /** criterionId → note sur 100. */
  values: Record<string, number>;
  /** Total en points (somme des note% × max / 100). */
  points: number;
  submittedAt: number;
  /** Participant.markRound au moment de la note. Absent : 0. */
  round?: number;
}

/** Marque « ce siège a déjà noté ce candidat », sans la note : le remplaçant sait quoi ne pas renoter. */
export type ScoredMark = Pick<Score, 'id' | 'participantId' | 'tableId' | 'seatId' | 'judgeName'> & { judgeId: string | null };

export type NewContest = Omit<Contest, 'id' | 'createdAt'>;
export type NewParticipant = Pick<
  Participant,
  'bib' | 'name' | 'lastName' | 'firstName' | 'fields' | 'club' | 'category' | 'tableId'
>;

/** État affiché, plus « prep » et « tasting » : dans une étape d'avant ou d'après le chrono (voir stageOf). Leur nom est celui de l'étape (stageLabel). */
export type Stage = ParticipantStatus | 'prep' | 'tasting';

export const STATUS_LABELS: Record<Stage, string> = {
  registered: 'Inscrit',
  arrived: 'Arrivé',
  prep: 'Avant le chrono',
  ongoing: 'En cours',
  tasting: 'Après le chrono',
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
