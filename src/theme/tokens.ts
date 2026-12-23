/** Espacements, rayons et tailles de texte communs à toute l'app. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, full: 999 } as const;
export const font = { xs: 13, sm: 15, md: 17, lg: 20, xl: 24, xxl: 32, display: 44 } as const;

/**
 * Largeurs (dp) à partir desquelles la page change : `tablet` = tablette tenue debout, `split` = tablette posée, deux volets.
 * Les listes, elles, s'adaptent à la place réelle avec <Grid>.
 */
export const breakpoint = { tablet: 700, split: 1000 } as const;
/** Largeur maximale du contenu : page de travail, formulaire seul, bouton du bas. */
export const maxWidth = { page: 1280, form: 760, action: 560 } as const;

/** Palette claire des écrans de travail (organisateur, accueil, juge). */
export const C = {
  bg: '#F6F7F9',
  card: '#FFFFFF',
  cardAlt: '#F6F7F9',
  border: '#E2E8F0',
  /** Contour et texte d'aide des champs de saisie. */
  inputBorder: '#8A96A8',
  placeholder: '#64748B',
  text: '#0F172A',
  muted: '#475569',
  primary: '#1D4ED8',
  primarySoft: '#E6ECFD',
  success: '#15773C',
  successSoft: '#E1F4E8',
  warning: '#F5A524',
  warningText: '#8A4B00',
  warningSoft: '#FFF1D6',
  danger: '#C62828',
  dangerSoft: '#FDE8E8',
  neutral: '#475569',
  neutralSoft: '#E7EBF1',
  live: '#C2185B',
  highlight: '#FFC24B',
  onHighlight: '#0F172A',
};

/** Palette sombre des écrans lus de loin (speaker, affichage public). */
export const D = {
  bg: '#0B1220',
  card: '#172136',
  border: '#33415C',
  text: '#F8FAFC',
  muted: '#AAB6C8',
  sub: '#CBD5E1',
  accent: '#FFC24B',
  success: '#5FD68B',
  time: '#8FB4FF',
  live: '#C2185B',
  onLive: '#FFFFFF',
  onAccent: '#0B1220',
  accentSoft: '#2B2A2E',
};

/** Écran speaker : tailles lues debout, micro en main. `tablet` = tablette tenue debout, `wide` = en paysage. */
export const speaker = {
  phone: { number: 112, icon: 28, name: 44, value: 24, label: 16, row: 22, rowInfo: 18, rowNumber: 26, rowNumberBox: 60, pad: space.lg },
  tablet: { number: 160, icon: 34, name: 60, value: 30, label: 18, row: 25, rowInfo: 20, rowNumber: 30, rowNumberBox: 68, pad: space.xl },
  wide: { number: 200, icon: 40, name: 72, value: 34, label: 18, row: 28, rowInfo: 21, rowNumber: 32, rowNumberBox: 76, pad: space.xxl },
} as const;
export type SpeakerSizes = (typeof speaker)['phone' | 'tablet' | 'wide'];
