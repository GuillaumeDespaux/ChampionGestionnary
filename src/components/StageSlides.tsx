import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fieldRows, iconFields } from '@/lib/fields';
import { softName } from '@/lib/softName';
import type { Contest, Participant } from '@/lib/types';
import { D, radius, space, type SpeakerSizes } from '@/theme/tokens';

import { FieldIcons } from './FieldIcons';
import { Icon } from './Icon';

/** « depuis 12 min », mis à jour tout seul. */
export function useMinutesSince() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (at?: number | null) => {
    if (!at) return '';
    const min = Math.floor((now - at) / 60_000);
    return min < 1 ? "à l'instant" : `depuis ${min} min`;
  };
}

/**
 * Une page par candidat en piste, dans l'ordre des numéros : on glisse, on touche un numéro ou une flèche.
 * La page affichée suit le candidat, pas sa position : quand un autre entre ou sort, elle ne bouge pas.
 */
export function StageSlides({
  contest,
  onStage,
  selected,
  onSelect,
  sizes,
  wide,
}: {
  contest: Contest;
  onStage: Participant[];
  selected: string | null;
  onSelect: (id: string) => void;
  sizes: SpeakerSizes;
  wide: boolean;
}) {
  const list = useRef<FlatList<Participant>>(null);
  const { bottom } = useSafeAreaInsets();
  const since = useMinutesSince();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [lastIndex, setLastIndex] = useState(0);
  const found = onStage.findIndex((p) => p.id === selected);
  // Le candidat affiché vient de terminer : on montre celui qui prend sa place.
  const index = found >= 0 ? found : Math.min(lastIndex, onStage.length - 1);
  const order = onStage.map((p) => p.id).join('|');

  useEffect(() => {
    if (box.width) list.current?.scrollToOffset({ offset: index * box.width, animated: false });
    // Seulement quand la liste ou la taille change : pendant un glissement, c'est le doigt qui décide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, box.width]);

  const show = (i: number) => {
    const p = onStage[i];
    if (!p || (p.id === selected && i === lastIndex)) return;
    setLastIndex(i);
    onSelect(p.id);
  };
  const go = (i: number) => {
    if (i >= 0 && i < onStage.length) list.current?.scrollToOffset({ offset: i * box.width, animated: true });
  };

  return (
    <View style={{ flex: 1 }}>
      {onStage.length > 1 && (
        <View style={st.nav}>
          <Arrow side="left" to={onStage[index - 1]} onPress={() => go(index - 1)} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.numbers} style={{ flex: 1 }}>
            {onStage.map((p, i) => {
              const active = i === index;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Numéro ${p.bib}, ${p.name}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => go(i)}
                  style={[st.number, active && st.numberActive]}>
                  <Text style={[st.numberText, active && { color: D.onAccent }]}>{p.bib || '–'}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Arrow side="right" to={onStage[index + 1]} onPress={() => go(index + 1)} />
        </View>
      )}
      <View style={{ flex: 1 }} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {box.width > 0 && (
          <FlatList
            ref={list}
            data={onStage}
            keyExtractor={(p) => p.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: box.width, offset: box.width * i, index: i })}
            scrollEventThrottle={32}
            onScroll={(e) => show(Math.round(e.nativeEvent.contentOffset.x / box.width))}
            extraData={since}
            renderItem={({ item }) => (
              <View style={{ width: box.width }}>
                <Slide contest={contest} p={item} since={since(item.startedAt)} sizes={sizes} wide={wide} bottom={bottom} width={box.width} height={box.height} />
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}

function Arrow({ side, to, onPress }: { side: 'left' | 'right'; to?: Participant; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Candidat précédent' : 'Candidat suivant'}
      accessibilityState={{ disabled: !to }}
      disabled={!to}
      onPress={onPress}
      style={({ pressed }) => [st.arrow, { opacity: !to ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Icon name={side} size={28} color={D.text} />
    </Pressable>
  );
}

function Slide({
  contest,
  p,
  since,
  sizes,
  wide,
  bottom,
  width,
  height,
}: {
  contest: Contest;
  p: Participant;
  since: string;
  sizes: SpeakerSizes;
  wide: boolean;
  bottom: number;
  width: number;
  height: number;
}) {
  const table = contest.tables.find((t) => t.id === p.tableId)?.name;
  // Un nom long rétrécit au lieu d'être coupé au milieu d'un mot (une capitale grasse ≈ 0,72 × la taille).
  const longest = Math.max(1, ...p.name.split(/\s+|(?<=-)/).map((w) => w.length));
  const nameWidth = (wide ? width * 0.66 - space.xxl : width) - sizes.pad * 2;
  const nameSize = Math.min(sizes.name, Math.floor(nameWidth / (longest * 0.72)));
  const rows = fieldRows(contest, p, 'showToSpeaker');
  return (
    <ScrollView
      nestedScrollEnabled
      contentContainerStyle={[
        { minHeight: height, padding: sizes.pad, paddingBottom: bottom + sizes.pad, gap: wide ? space.xxl : space.lg },
        wide && { flexDirection: 'row', alignItems: 'center' },
      ]}>
      <View style={wide ? st.sideWide : st.sidePhone}>
        <Text style={st.live}>EN PISTE</Text>
        <Text style={[st.bigNumber, { fontSize: sizes.number, lineHeight: sizes.number * 1.1 }]} numberOfLines={1} adjustsFontSizeToFit>
          {p.bib || '–'}
        </Text>
        <Text style={[st.where, { fontSize: sizes.value }]}>{[table, since].filter(Boolean).join(' · ')}</Text>
      </View>
      <View style={[{ gap: space.lg }, wide && { flex: 1 }]}>
        <Text accessibilityRole="header" style={[st.name, { fontSize: nameSize, lineHeight: nameSize * 1.15 }]}>
          {softName(p.name)}
        </Text>
        <FieldIcons dark labels fields={iconFields(contest, p, 'showToSpeaker')} size={sizes.icon} />
        {rows.map((r) => (
          <View key={r.id} style={st.info}>
            <Text style={[st.label, { fontSize: sizes.label }]}>{r.label}</Text>
            <Text style={[st.value, { fontSize: sizes.value, lineHeight: sizes.value * 1.3 }]}>{r.value}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  arrow: { width: 56, height: 56, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: D.card },
  numbers: { flexGrow: 1, justifyContent: 'center', gap: space.sm },
  number: {
    minWidth: 56,
    height: 56,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: D.border,
    backgroundColor: D.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberActive: { backgroundColor: D.accent, borderColor: D.accent },
  numberText: { color: D.text, fontSize: 24, fontWeight: '800' },
  sidePhone: { alignItems: 'center' },
  sideWide: { width: '34%', alignItems: 'center' },
  live: { color: D.onLive, backgroundColor: D.live, fontWeight: '800', fontSize: 16, letterSpacing: 1, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.full, overflow: 'hidden' },
  bigNumber: { color: D.accent, fontWeight: '900', textAlign: 'center', alignSelf: 'stretch' },
  where: { color: D.sub, fontWeight: '600', textAlign: 'center' },
  name: { color: D.text, fontWeight: '900' },
  info: { borderLeftWidth: 4, borderColor: D.accent, paddingLeft: space.md, gap: space.xs },
  label: { color: D.muted, fontWeight: '700' },
  value: { color: D.text, fontWeight: '700' },
});
