import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { clockText, elapsed, limitMs, overSeconds } from '@/lib/passage';
import type { Contest, Participant } from '@/lib/types';
import { useNow } from '@/lib/useNow';
import { C, D, font, radius, space } from '@/theme/tokens';

import { Icon } from './Icon';

/** Au-delà de cette part du temps limite, le chrono prévient. */
const SOON = 0.8;

/**
 * Chrono d'un passage : temps écoulé, temps limite, dépassement. Jamais de points ici : il est vu par les juges et le speaker.
 */
export function StageClock({ contest, p, dark, size = font.md, style }: { contest: Contest; p: Participant; dark?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const now = useNow();
  const ms = elapsed(p, now);
  if (ms === null) return null;
  const limit = limitMs(contest);
  const over = overSeconds(contest, ms);
  const soon = !!limit && ms >= limit * SOON;
  const [bg, fg] = over
    ? dark
      ? [D.live, D.onLive]
      : [C.dangerSoft, C.danger]
    : soon
      ? dark
        ? [D.accent, D.onAccent]
        : [C.warningSoft, C.warningText]
      : dark
        ? [D.bg, D.text]
        : [C.neutralSoft, C.text];
  const text = limit ? `${clockText(ms)} / ${clockText(limit)}` : clockText(ms);
  return (
    <View
      accessible
      accessibilityLabel={over ? `Temps dépassé de ${clockText(over * 1000)}` : `Chrono ${text}`}
      style={[
        { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, backgroundColor: bg, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.xs },
        style,
      ]}>
      <Icon name="clock" size={Math.round(size * 1.1)} color={fg} />
      <Text style={{ color: fg, fontSize: size, lineHeight: size * 1.35, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{text}</Text>
      {over > 0 && <Text style={{ color: fg, fontSize: size * 0.85, fontWeight: '700' }}>dépassé de {clockText(over * 1000)}</Text>}
    </View>
  );
}
