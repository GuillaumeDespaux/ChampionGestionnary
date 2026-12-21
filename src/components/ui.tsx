import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ParticipantStatus } from '@/lib/types';
import { C, font, radius, space } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: C.primarySoft, fg: C.primary },
  success: { bg: C.successSoft, fg: C.success },
  warning: { bg: C.warningSoft, fg: C.warningText },
  danger: { bg: C.dangerSoft, fg: C.danger },
  neutral: { bg: C.neutralSoft, fg: C.neutral },
};

export const STATUS_TONES: Record<ParticipantStatus, Tone> = {
  registered: 'neutral',
  arrived: 'primary',
  ongoing: 'warning',
  done: 'success',
  withdrawn: 'danger',
};

/** Hauteur du clavier ouvert (0 s'il est fermé) : la page se réduit pour que le champ actif reste visible. */
function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/** Page défilante. `header` reste visible en haut, `footer` (action principale) reste visible en bas. */
export function Screen({ children, header, footer }: { children: ReactNode; header?: ReactNode; footer?: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <View style={[s.screen, keyboard > 0 && { paddingBottom: keyboard + bottom }]}>
      {header && (
        <View style={s.header}>
          <View style={s.footerInner}>{header}</View>
        </View>
      )}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.pad, { paddingBottom: footer ? 24 : bottom + 32 }]}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer && keyboard === 0 && (
        <View style={[s.footer, { paddingBottom: bottom + 12 }]}>
          <View style={s.footerInner}>{footer}</View>
        </View>
      )}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={s.h1}>{children}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={s.h2}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function T({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.text, style]}>{children}</Text>;
}

type BtnVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'ghost';
const BUTTONS: Record<BtnVariant, { bg: string; fg: string }> = {
  primary: { bg: C.primary, fg: '#FFFFFF' },
  secondary: { bg: C.primarySoft, fg: C.primary },
  success: { bg: C.success, fg: '#FFFFFF' },
  warning: { bg: C.warning, fg: C.text },
  danger: { bg: C.dangerSoft, fg: C.danger },
  ghost: { bg: 'transparent', fg: C.muted },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  big,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  disabled?: boolean;
  big?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { bg, fg } = BUTTONS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        big && s.btnBig,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={big ? 24 : 20} color={fg} />}
      <Text style={[s.btnText, { color: fg }, big && s.btnTextBig]}>{title}</Text>
    </Pressable>
  );
}

/** Bouton carré avec une icône seule ; `label` est lu par les lecteurs d'écran. */
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'neutral',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: Tone;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.iconBtn, { backgroundColor: TONES[tone].bg, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={20} color={TONES[tone].fg} />
    </Pressable>
  );
}

/** Ligne de menu : toute la carte est touchable. */
export function NavCard({
  icon,
  title,
  sub,
  onPress,
  onLongPress,
  tone = 'primary',
  right,
  style,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  onPress: () => void;
  onLongPress?: () => void;
  tone?: Tone;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [s.card, s.nav, pressed && { backgroundColor: C.primarySoft }, style]}>
      <View style={[s.navIcon, { backgroundColor: TONES[tone].bg }]}>
        <Icon name={icon} size={24} color={TONES[tone].fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.navTitle}>{title}</Text>
        {!!sub && <Text style={s.muted}>{sub}</Text>}
      </View>
      {right}
      <Icon name="right" size={20} color={C.muted} />
    </Pressable>
  );
}

export function Field({ label, containerStyle, ...props }: TextInputProps & { label: string; containerStyle?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#7A879B" {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  return (
    <View style={[s.badge, { backgroundColor: TONES[tone].bg }]}>
      <Text style={[s.badgeText, { color: TONES[tone].fg }]}>{label}</Text>
    </View>
  );
}

export function Row({ children, style, wrap }: { children: ReactNode; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[s.row, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[s.chip, active && { backgroundColor: C.primary, borderColor: C.primary }]}>
      <Text style={[s.chipText, active && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

/** Choix unique parmi quelques options, sur toute la largeur. */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <View style={s.segmented}>
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.key)}
            style={[s.segment, active && { backgroundColor: C.primary }]}>
            <Text style={[s.chipText, { textAlign: 'center' }, active && { color: '#FFFFFF' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Progress({ value, max, tone = 'primary' }: { value: number; max: number; tone?: Tone }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={s.track}>
      <View style={{ width: `${pct}%`, height: '100%', borderRadius: 99, backgroundColor: TONES[tone].fg }} />
    </View>
  );
}

/** Message d'aide quand une liste est vide. */
export function Empty({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 36 }}>
      <View style={s.navIcon}>
        <Icon name={icon} size={26} color={C.primary} />
      </View>
      <Text style={[s.h2, { textAlign: 'center' }]}>{title}</Text>
      {!!text && <Text style={[s.muted, { textAlign: 'center' }]}>{text}</Text>}
    </Card>
  );
}

/** Écran affiché quand cet appareil n'a pas le rôle requis. */
export function NoAccess() {
  return (
    <Screen>
      <Empty icon="key" title="Accès réservé" text="Cet écran demande un autre code. Demande-le à l'organisateur, puis saisis-le sur l'accueil." />
      <Button title="Retour à l'accueil" onPress={() => router.dismissTo('/')} />
    </Screen>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: space.lg, gap: space.md, width: '100%', maxWidth: 1000, alignSelf: 'center' },
  header: { backgroundColor: C.card, borderBottomWidth: 1, borderColor: C.border, paddingHorizontal: 16, paddingVertical: 12 },
  footer: { backgroundColor: C.card, borderTopWidth: 1, borderColor: C.border, paddingHorizontal: 16, paddingTop: 12 },
  footerInner: { width: '100%', maxWidth: 968, alignSelf: 'center', gap: 8 },
  card: { elevation: 1, backgroundColor: C.card, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: C.border, gap: 12 },
  h1: { color: C.text, fontSize: font.xl, lineHeight: 30, fontWeight: '800' },
  h2: { color: C.text, fontSize: font.lg, lineHeight: 26, fontWeight: '700' },
  text: { color: C.text, fontSize: font.md, lineHeight: 24 },
  muted: { color: C.muted, fontSize: font.sm, lineHeight: 21 },
  btn: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnBig: { minHeight: 56, borderRadius: radius.md },
  btnText: { fontWeight: '700', fontSize: font.md, flexShrink: 1, textAlign: 'center' },
  btnTextBig: { fontSize: font.lg },
  iconBtn: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center' },
  navIcon: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft },
  navTitle: { color: C.text, fontSize: font.md, lineHeight: 23, fontWeight: '700' },
  label: { color: C.text, fontSize: font.sm, fontWeight: '600' },
  input: {
    minHeight: 50,
    backgroundColor: C.card,
    color: C.text,
    borderWidth: 1,
    borderColor: '#8A96A8',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: font.md,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, alignSelf: 'flex-start' },
  badgeText: { fontWeight: '700', fontSize: font.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  chipText: { color: C.text, fontSize: font.sm, fontWeight: '600' },
  segmented: { flexDirection: 'row', backgroundColor: C.neutralSoft, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  track: { height: 8, borderRadius: radius.full, backgroundColor: C.neutralSoft, overflow: 'hidden' },
});
