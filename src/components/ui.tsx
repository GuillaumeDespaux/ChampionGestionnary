import { router } from 'expo-router';
import { Children, createContext, isValidElement, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Stage } from '@/lib/types';
import { breakpoint, C, font, maxWidth, radius, space } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
const TONES: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: C.primarySoft, fg: C.primary },
  success: { bg: C.successSoft, fg: C.success },
  warning: { bg: C.warningSoft, fg: C.warningText },
  danger: { bg: C.dangerSoft, fg: C.danger },
  neutral: { bg: C.neutralSoft, fg: C.neutral },
};

export const STATUS_TONES: Record<Stage, Tone> = {
  registered: 'neutral',
  arrived: 'primary',
  prep: 'primary',
  ongoing: 'warning',
  tasting: 'warning',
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

/** Forme de la page : `tablet` = tablette tenue debout ou plus large, `split` = assez large pour deux volets. */
export function useLayout() {
  const { width } = useWindowDimensions();
  return { tablet: width >= breakpoint.tablet, split: width >= breakpoint.split };
}

/**
 * Page défilante. `header` reste visible en haut, `footer` (action principale) reste visible en bas.
 * `form` : page étroite, pour un formulaire seul. `topKey` : la page remonte en haut quand cette valeur change (formulaire ouvert).
 */
export function Screen({
  children,
  header,
  footer,
  form,
  wideFooter,
  topKey,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  form?: boolean;
  /** Le bas de page garde toute la largeur au lieu d'un bouton centré. */
  wideFooter?: boolean;
  topKey?: string | false | null;
}) {
  const { tablet } = useLayout();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const side = { paddingHorizontal: tablet ? space.xl : space.lg };
  const inner = { maxWidth: form ? maxWidth.form : maxWidth.page };
  useEffect(() => {
    if (topKey) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [topKey]);
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <View style={[s.screen, keyboard > 0 && { paddingBottom: keyboard + bottom }]}>
      {header && (
        <View style={[s.header, side]}>
          <View style={[s.inner, inner]}>{header}</View>
        </View>
      )}
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={[s.pad, side, { maxWidth: inner.maxWidth + side.paddingHorizontal * 2 }, { paddingBottom: footer ? 24 : bottom + 32 }]}
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer && keyboard === 0 && (
        <View style={[s.footer, side, { paddingBottom: bottom + 12 }]}>
          <View style={[s.inner, wideFooter ? inner : { maxWidth: maxWidth.action }]}>{footer}</View>
        </View>
      )}
    </View>
  );
}

/** Page en attente des données. */
export function Loading() {
  return (
    <Screen>
      <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: space.md, paddingVertical: 64 }}>
        <ActivityIndicator size="large" color={C.primary} />
        <Text style={s.muted}>Chargement…</Text>
      </View>
    </Screen>
  );
}

/**
 * Deux volets côte à côte sur une tablette posée, l'un sous l'autre sinon. L'arbre ne change pas quand on tourne la tablette :
 * un formulaire commencé n'est pas perdu.
 */
export function Split({ side, children, sideWidth }: { side: ReactNode; children: ReactNode; sideWidth?: number }) {
  const { split } = useLayout();
  // Tailles écrites en entier dans les deux sens : sinon, à la rotation, l'ancienne largeur reste et la liste déborde.
  const pane = split
    ? { flexGrow: 1, flexShrink: 1, flexBasis: 0, width: 'auto' as const, minWidth: 0 }
    : { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' as const, width: '100%' as const, minWidth: 0 };
  const aside = split && sideWidth ? { ...pane, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' as const, width: sideWidth } : pane;
  return (
    <View style={{ flexDirection: split ? 'row' : 'column', gap: split ? space.xl : space.md, alignItems: 'flex-start' }}>
      <View style={[{ gap: space.md }, aside]}>{side}</View>
      <View style={[{ gap: space.md }, pane]}>{children}</View>
    </View>
  );
}

/** Dans une <Grid> : prend toute la ligne (formulaire ouvert, titre). */
export function Full({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Vrai dans une case de <Grid> : la carte remplit la hauteur de sa ligne. */
const InGrid = createContext(false);

/**
 * Autant de colonnes que la place le permet, chacune d'au moins `min` dp. Le calcul part de la largeur réelle du bloc,
 * donc une grille marche aussi dans un volet étroit.
 */
export function Grid({ children, min = 320, gap = space.md, max = 4 }: { children: ReactNode; min?: number; gap?: number; max?: number }) {
  const [width, setWidth] = useState(0);
  const items = Children.toArray(children);
  const columns = Math.max(1, Math.min(max, Math.floor((width + gap) / (min + gap))));
  if (!items.length) return null;
  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -gap / 2 }}>
        {items.map((child, i) => {
          const full = isValidElement(child) && child.type === Full;
          return (
            <View
              key={isValidElement(child) ? child.key : i}
              style={{ width: full ? '100%' : `${100 / columns}%`, padding: gap / 2 }}>
              <InGrid.Provider value={!full}>{child}</InGrid.Provider>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const fill = useContext(InGrid);
  return (
    <InGrid.Provider value={false}>
      <View style={[s.card, fill && { flexGrow: 1 }, style]}>{children}</View>
    </InGrid.Provider>
  );
}

/** Numéro d'un candidat (ou rang) : même repère sur toutes les pages. */
export function NumberBox({ value, tone = 'neutral' }: { value: string | number; tone?: Tone }) {
  return (
    <View style={[s.number, { backgroundColor: TONES[tone].bg }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.numberText, { color: tone === 'neutral' ? C.text : TONES[tone].fg }]}>
        {value || '–'}
      </Text>
    </View>
  );
}

export function IconBox({ icon, tone = 'primary' }: { icon: IconName; tone?: Tone }) {
  return (
    <View style={[s.navIcon, { backgroundColor: TONES[tone].bg }]}>
      <Icon name={icon} size={24} color={TONES[tone].fg} />
    </View>
  );
}

/** Intitulé d'un groupe de choix dans un formulaire. */
export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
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
  fit,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  disabled?: boolean;
  big?: boolean;
  loading?: boolean;
  /** Sur tablette, le bouton prend la largeur de son texte au lieu de traverser l'écran. */
  fit?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { tablet } = useLayout();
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
        fit && tablet && s.btnFit,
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

/** Ligne de menu : toute la carte est touchable. `number` remplace l'icône ; `badge` se place sous le texte. */
export function NavCard({
  icon,
  title,
  sub,
  onPress,
  onLongPress,
  tone = 'primary',
  number,
  badge,
  style,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  onPress: () => void;
  onLongPress?: () => void;
  tone?: Tone;
  number?: string | number;
  badge?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const fill = useContext(InGrid);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [s.card, s.nav, fill && { flexGrow: 1 }, pressed && { backgroundColor: C.primarySoft }, style]}>
      {number !== undefined ? (
        <NumberBox value={number} tone={tone} />
      ) : (
        <IconBox icon={icon} tone={tone} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.navTitle}>{title}</Text>
        {!!sub && <Text style={s.muted}>{sub}</Text>}
        {badge && <View style={{ marginTop: 4 }}>{badge}</View>}
      </View>
      <Icon name="right" size={20} color={C.muted} />
    </Pressable>
  );
}

export function Field({ label, containerStyle, ...props }: TextInputProps & { label: string; containerStyle?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={C.placeholder} {...props} style={[s.input, props.style]} />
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

/** Un nombre avec − et +. Un appui long avance vite. `label` : ce que l'on compte, lu avec le nombre. */
export function Stepper({ label, value, onChange, min = 1, max = 50 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const latest = useRef({ value, onChange });
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    latest.current = { value, onChange };
  });
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const step = (by: number) => {
    const next = latest.current.value + by;
    if (next < min || next > max) return stop();
    latest.current.onChange(next);
  };
  const hold = (by: number) => {
    let before = latest.current.value;
    step(by);
    timer.current = setInterval(() => {
      // Le nombre n'a pas bougé (changement refusé) : on s'arrête.
      if (latest.current.value === before) return stop();
      before = latest.current.value;
      step(by);
    }, 150);
  };
  const button = (icon: IconName, by: number, name: string, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => step(by)}
      onLongPress={() => hold(by)}
      onPressOut={stop}
      style={({ pressed }) => [s.iconBtn, { backgroundColor: C.primarySoft, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={22} color={C.primary} />
    </Pressable>
  );
  return (
    <View style={s.stepper}>
      {button('minus', -1, `Moins : ${label}`, value <= min)}
      <Text accessibilityLabel={`${label} : ${value}`} accessibilityLiveRegion="polite" style={s.stepperValue}>
        {value}
      </Text>
      {button('plus', 1, `Plus : ${label}`, value >= max)}
    </View>
  );
}

/** Onglets d'une page, à mettre dans `header`. Ils se partagent la largeur, et défilent si le texte est trop grand. `alert` : un point rouge. */
export function Tabs<K extends string>({ options, value, onChange }: { options: { key: K; label: string; alert?: boolean }[]; value: K; onChange: (key: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.tabs} contentContainerStyle={{ flexGrow: 1 }} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityLabel={o.alert ? `${o.label}, à corriger` : o.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.key)}
            style={[s.tab, active && { borderColor: C.primary }]}>
            <Text style={[s.chipText, { color: active ? C.primary : C.muted }]}>{o.label}</Text>
            {o.alert && <View style={s.tabDot} />}
          </Pressable>
        );
      })}
    </ScrollView>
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
  pad: { paddingTop: space.lg, gap: space.md, width: '100%', alignSelf: 'center' },
  header: { backgroundColor: C.card, borderBottomWidth: 1, borderColor: C.border, paddingVertical: 12 },
  footer: { backgroundColor: C.card, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 },
  inner: { width: '100%', alignSelf: 'center', gap: 8 },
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
  btnFit: { alignSelf: 'flex-start', minWidth: 280 },
  btnText: { fontWeight: '700', fontSize: font.md, flexShrink: 1, textAlign: 'center' },
  btnTextBig: { fontSize: font.lg },
  iconBtn: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  number: { minWidth: 48, height: 48, paddingHorizontal: 6, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: font.lg, lineHeight: 26, fontWeight: '800' },
  nav: { flexDirection: 'row', alignItems: 'center' },
  navIcon: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primarySoft },
  navTitle: { color: C.text, fontSize: font.md, lineHeight: 23, fontWeight: '700' },
  label: { color: C.text, fontSize: font.sm, fontWeight: '600' },
  input: {
    minHeight: 50,
    backgroundColor: C.card,
    color: C.text,
    borderWidth: 1,
    borderColor: C.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: font.md,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, alignSelf: 'flex-start' },
  badgeText: { fontWeight: '700', fontSize: font.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  chipText: { color: C.text, fontSize: font.sm, fontWeight: '600' },
  segmented: { flexDirection: 'row', backgroundColor: C.neutralSoft, borderRadius: radius.md, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 48, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepperValue: { minWidth: 52, textAlign: 'center', color: C.text, fontSize: font.xl, fontWeight: '800', fontVariant: ['tabular-nums'] },
  // Collés aux bords du bandeau, qui a sa propre marge.
  tabs: { marginVertical: -12 },
  tab: { flexGrow: 1, minHeight: 48, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderBottomWidth: 3, borderColor: 'transparent' },
  tabDot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: C.danger },
  track: { height: 8, borderRadius: radius.full, backgroundColor: C.neutralSoft, overflow: 'hidden' },
});
