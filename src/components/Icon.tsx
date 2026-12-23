import Svg, { Circle, Path } from 'react-native-svg';

/** Icônes au trait (24 × 24), dessinées pour l'app : aucune police ni dépendance à ajouter. */
const ICONS = {
  settings: { d: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4', c: [[16, 6, 2], [8, 12, 2], [14, 18, 2]] },
  key: { d: 'M11 12l8-8M16 7l3 3', c: [[8, 15, 4]] },
  users: {
    d: 'M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.3c2.2.8 3.5 2.9 3.5 5.7',
    c: [[9, 8, 3.5]],
  },
  star: { d: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z' },
  mic: { d: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3' },
  trophy: { d: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 14v4M8 21h8M10 18h4' },
  monitor: { d: 'M3 4h18v12H3zM8 20h8M12 16v4' },
  tablet: { d: 'M6 3h12v18H6zM11 18h2' },
  scan: { d: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h3v3H8zM13 13h3v3h-3z' },
  minus: { d: 'M5 12h14' },
  plus: { d: 'M12 5v14M5 12h14' },
  check: { d: 'M5 12.5l4.5 4.5L19 7.5' },
  play: { d: 'M7 4l13 8-13 8z' },
  stop: { d: 'M6 6h12v12H6z' },
  close: { d: 'M6 6l12 12M18 6L6 18' },
  left: { d: 'M15 5l-7 7 7 7' },
  right: { d: 'M9 5l7 7-7 7' },
  more: { d: '', c: [[5, 12, 1.2], [12, 12, 1.2], [19, 12, 1.2]] },
  down: { d: 'M5 9l7 7 7-7' },
  up: { d: 'M5 15l7-7 7 7' },
  edit: { d: 'M4 20l1-4.5L16 4.5l3.5 3.5-11 11zM13.5 7l3.5 3.5' },
  trash: { d: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13' },
  file: { d: 'M14 3H6v18h12V7zM14 3v4h4M12 17v-6M9.5 13.5L12 11l2.5 2.5' },
  undo: { d: 'M4 9h10a5 5 0 0 1 0 10H9M8 5L4 9l4 4' },
  refresh: { d: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6' },
  cloud: { d: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1-1 8.5z' },
  video: { d: 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5' },
  camera: { d: 'M3 7h4l2-3h6l2 3h4v13H3z', c: [[12, 13, 3.5]] },
  heart: { d: 'M12 20C5 15 3 11.5 3 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 1.5c0 3-2 6.5-9 11.5z' },
  leaf: { d: 'M5 19C4 9 10 4 20 4c0 10-5 16-13 13M5 19c2-5 5-8 9-10' },
  alert: { d: 'M12 3L2 20h20zM12 10v4M12 17v.01' },
  bell: { d: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4M12 3v2' },
  bellOff: { d: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4M4 3l16 18' },
  flag: { d: 'M5 21V4M5 4c5-2 8 2 14 0v10c-6 2-9-2-14 0' },
  music: { d: 'M9 18V5l11-2v13', c: [[6, 18, 3], [17, 16, 3]] },
  globe: { d: 'M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', c: [[12, 12, 9]] },
  clock: { d: 'M12 7v5l3.5 2', c: [[12, 12, 9]] },
  hand: { d: 'M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.8-2.82L7 15' },
  gift: { d: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 7 7 7 5s4-2 5 3c1-5 5-5 5-3s-2 3-5 3' },
  fire: { d: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2.5-5C9 11 10 12 11 12c1-3-1-5 1-9z' },
  bolt: { d: 'M13 3L5 14h6l-1 7 8-11h-6z' },
  home: { d: 'M3 11l9-8 9 8M5 9.5V20h14V9.5M10 20v-6h4v6' },
  sparkle: { d: 'M11 4l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L9 9.5zM19 3v4M17 5h4' },
  info: { d: 'M12 11v6M12 7.5v.01', c: [[12, 12, 9]] },
  swap: { d: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4' },
} satisfies Record<string, { d: string; c?: number[][] }>;

export type IconName = keyof typeof ICONS;

/** Icônes proposées pour les champs « Icône » des participants. */
export const FIELD_ICONS: { name: IconName; label: string }[] = [
  { name: 'mic', label: 'Micro' },
  { name: 'video', label: 'Vidéo' },
  { name: 'camera', label: 'Photo' },
  { name: 'star', label: 'Étoile' },
  { name: 'sparkle', label: 'Nouveau' },
  { name: 'heart', label: 'Cœur' },
  { name: 'fire', label: 'Feu' },
  { name: 'bolt', label: 'Éclair' },
  { name: 'home', label: 'Maison' },
  { name: 'trophy', label: 'Coupe' },
  { name: 'alert', label: 'Attention' },
  { name: 'leaf', label: 'Feuille' },
  { name: 'flag', label: 'Drapeau' },
  { name: 'globe', label: 'Monde' },
  { name: 'music', label: 'Musique' },
  { name: 'gift', label: 'Cadeau' },
  { name: 'clock', label: 'Horloge' },
  { name: 'info', label: 'Info' },
];

/** Icône enregistrée pour un champ ; l'étoile si elle n'existe plus. */
export function fieldIcon(name: string | undefined): IconName {
  return FIELD_ICONS.find((i) => i.name === name)?.name ?? 'star';
}

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const icon: { d: string; c?: number[][] } = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={icon.d} />
      {icon.c?.map(([cx, cy, r]) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
    </Svg>
  );
}
