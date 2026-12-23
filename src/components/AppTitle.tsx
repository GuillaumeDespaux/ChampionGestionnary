import { Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { C, font, space } from '@/theme/tokens';

export const APP_NAME = 'ChampionGest';

/** Logo de l'app : un « C », un podium et l'étoile du champion. Mêmes tracés que `assets/logo/icon.svg`. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Rect width={1024} height={1024} rx={230} fill={C.primary} />
      <Path d="M765.2 274.6A330 330 0 1 0 765.2 749.4" fill="none" stroke={C.card} strokeWidth={88} strokeLinecap="round" />
      <Path
        d="M372 676V570a22 22 0 0 1 22 -22h64a22 22 0 0 1 22 22V676zM494 676V498a22 22 0 0 1 22 -22h64a22 22 0 0 1 22 22V676zM616 676V612a22 22 0 0 1 22 -22h64a22 22 0 0 1 22 22V676z"
        fill={C.card}
      />
      <Path
        d="M548 296L568.6 337.7L614.6 344.4L581.3 376.8L589.1 422.6L548 401L506.9 422.6L514.7 376.8L481.4 344.4L527.4 337.7z"
        fill={C.highlight}
        stroke={C.highlight}
        strokeWidth={18}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** En-tête de l'accueil : logo et nom de l'app. */
export function AppTitle() {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={APP_NAME} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Logo />
      <Text numberOfLines={1} style={{ fontSize: font.lg, fontWeight: '700', color: C.text }}>
        Champion<Text style={{ color: C.primary }}>Gest</Text>
      </Text>
    </View>
  );
}
