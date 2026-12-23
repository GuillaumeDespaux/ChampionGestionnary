import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { clockText, elapsed, limitMs, overLimit } from '@/lib/passage';
import { allTimers, mainName, runningTimer, runOf } from '@/lib/timers';
import type { Contest, Participant } from '@/lib/types';
import { useNow } from '@/lib/useNow';
import { C, D, font, radius, space } from '@/theme/tokens';

import { Icon } from './Icon';

/** Au-delà de cette part du temps limite, le chrono prévient. */
const SOON = 0.8;

type Look = { dark?: boolean; size?: number; style?: StyleProp<ViewStyle> };
type Props = Look & { contest: Contest; p: Participant };

/** Chrono principal d'un passage. Il porte le nom de son étape dès que le concours a d'autres chronos. */
export function StageClock({ contest, p, ...look }: Props) {
  const ms = elapsed(p, useNow());
  return ms === null ? null : <ClockChip ms={ms} limit={limitMs(contest)} name={allTimers(contest).length ? mainName(contest) : ''} {...look} />;
}

/** Chrono en plus qui tourne pour ce candidat (ex. « Installation »). Rien s'il n'y en a pas. */
export function RunningClock({ contest, p, ...look }: Props) {
  const now = useNow();
  const t = runningTimer(contest, p);
  return t ? <ClockChip ms={Math.max(0, now - runOf(p, t.id)!.startedAt)} limit={t.limitMin * 60_000} name={t.name} {...look} /> : null;
}

/** Temps écoulé, temps limite, dépassement. Jamais de points ici : il est vu par les juges et le speaker. */
function ClockChip({ ms, limit, name, dark, size = font.md, style }: Look & { ms: number; limit: number; name: string }) {
  const over = overLimit(limit, ms);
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
      accessibilityLabel={over ? `${name ? `${name}, temps` : 'Temps'} dépassé de ${clockText(over * 1000)}` : `Chrono ${name ? `${name} ` : ''}${text}`}
      style={[
        { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, backgroundColor: bg, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.xs },
        style,
      ]}>
      <Icon name="clock" size={Math.round(size * 1.1)} color={fg} />
      {!!name && <Text style={{ color: fg, fontSize: size * 0.85, fontWeight: '700' }}>{name}</Text>}
      <Text style={{ color: fg, fontSize: size, lineHeight: size * 1.35, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{text}</Text>
      {over > 0 && <Text style={{ color: fg, fontSize: size * 0.85, fontWeight: '700' }}>dépassé de {clockText(over * 1000)}</Text>}
    </View>
  );
}
