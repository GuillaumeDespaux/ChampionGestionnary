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
  swap: { d: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4' },
} satisfies Record<string, { d: string; c?: number[][] }>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  const icon: { d: string; c?: number[][] } = ICONS[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={icon.d} />
      {icon.c?.map(([cx, cy, r]) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
    </Svg>
  );
}
