import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import type { ParticipantStatus } from '@/lib/types';

export const C = {
  bg: '#0F172A',
  card: '#1E293B',
  cardAlt: '#273449',
  border: '#334155',
  text: '#F8FAFC',
  muted: '#94A3B8',
  primary: '#3B82F6',
  success: '#22C55E',
  warning: '#F59E0B',
  danger: '#EF4444',
  live: '#E11D48',
};

export const STATUS_COLORS: Record<ParticipantStatus, string> = {
  registered: '#64748B',
  arrived: C.primary,
  ongoing: C.warning,
  done: C.success,
  withdrawn: C.danger,
};

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={[s.screen, s.pad]}>{children}</View>;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  return <Text style={s.h2}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function T({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.text, style]}>{children}</Text>;
}

type BtnVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  big,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  disabled?: boolean;
  big?: boolean;
  style?: ViewStyle;
}) {
  const bg: Record<BtnVariant, string> = {
    primary: C.primary,
    secondary: C.cardAlt,
    success: C.success,
    warning: C.warning,
    danger: C.danger,
    ghost: 'transparent',
  };
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        big && s.btnBig,
        { backgroundColor: bg[variant], opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: C.border },
        style,
      ]}>
      <Text style={[s.btnText, big && s.btnTextBig]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 12, flexGrow: 1 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[s.badge, { backgroundColor: color }]}>
      <Text style={s.badgeText}>{label}</Text>
    </View>
  );
}

export function Row({ children, style, wrap }: { children: ReactNode; style?: ViewStyle; wrap?: boolean }) {
  return <View style={[s.row, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && { backgroundColor: C.primary, borderColor: C.primary }]}>
      <Text style={[s.text, { fontSize: 14 }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 16, gap: 12, paddingBottom: 48 },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: C.border, gap: 8 },
  h1: { color: C.text, fontSize: 26, fontWeight: '800' },
  h2: { color: C.text, fontSize: 19, fontWeight: '700' },
  text: { color: C.text, fontSize: 16 },
  muted: { color: C.muted, fontSize: 14 },
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnBig: { paddingVertical: 20, borderRadius: 14 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnTextBig: { fontSize: 20 },
  label: { color: C.muted, fontSize: 13, marginBottom: 4 },
  input: {
    backgroundColor: C.bg,
    color: C.text,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border },
});

/** Écran affiché quand cet appareil n'a pas le rôle requis. */
export function NoAccess() {
  return (
    <Screen>
      <H2>Accès réservé</H2>
      <Muted>Cet appareil n'a pas le rôle nécessaire pour cet écran. Rejoins avec le bon code depuis l'accueil.</Muted>
    </Screen>
  );
}
