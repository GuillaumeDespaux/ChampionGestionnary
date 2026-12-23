import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FieldIcons } from '@/components/FieldIcons';
import { Icon } from '@/components/Icon';
import { RunningClock, StageClock } from '@/components/StageClock';
import { StageSlides } from '@/components/StageSlides';
import { NoAccess } from '@/components/ui';
import { useContest, useDevicePref, useMyAccess, useParticipants, useScored } from '@/lib/BackendContext';
import { filledFields, iconFields } from '@/lib/fields';
import { atStep, stageOf } from '@/lib/passage';
import { allPlaces, clockIndex, placeNow, stepsOf } from '@/lib/phases';
import { softName } from '@/lib/softName';
import { runningTimer } from '@/lib/timers';
import { fmt, maxTotal } from '@/lib/scoring';
import type { Contest, Participant, ParticipantField, Stage } from '@/lib/types';
import { breakpoint, D, radius, space, speaker, type SpeakerSizes } from '@/theme/tokens';

type Mode = 'rows' | 'slides';

/**
 * Écran lu debout, micro en main, 100 % lecture seule. Deux vues, au choix du speaker :
 *  - Fiches : seulement les candidats en piste, un par page, on glisse de l'un à l'autre ;
 *  - Liste : en piste, les autres étapes, à suivre, derniers passages, et le classement s'il est publié.
 * Le speaker ne voit JAMAIS les notes pendant le concours.
 */
export default function Speaker() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const access = useMyAccess(id);
  const { width, height } = useWindowDimensions();
  const [mode, setMode] = useDevicePref<Mode>('speaker.view', 'rows');
  const [selected, setSelected] = useState<string | null>(null);

  if (access?.role !== 'organizer' && access?.role !== 'speaker') return <NoAccess />;
  if (!contest) return <View style={st.root} />;

  const wide = width > 800 && width > height;
  const sizes = wide ? speaker.wide : width >= breakpoint.tablet ? speaker.tablet : speaker.phone;
  const onStage = participants
    .filter((p) => p.status === 'ongoing')
    .sort((a, b) => String(a.bib).localeCompare(String(b.bib), 'fr', { numeric: true }));

  return (
    <View style={st.root}>
      <View style={[st.top, wide && { flexDirection: 'row', alignItems: 'center' }]}>
        <View style={[st.tabs, wide && { width: 440 }]}>
          <Tab label="Liste" active={mode === 'rows'} onPress={() => setMode('rows')} />
          <Tab label={`En piste (${onStage.length})`} active={mode === 'slides'} onPress={() => setMode('slides')} />
        </View>
        {!!contest.speakerMessage && (
          <View style={[st.message, wide && { flex: 1, paddingVertical: space.md }]} accessibilityLiveRegion="polite">
            <Text style={st.messageText}>{contest.speakerMessage}</Text>
          </View>
        )}
      </View>
      {mode === 'rows' ? (
        <Rows
          contest={contest}
          participants={participants}
          onStage={onStage}
          sizes={sizes}
          wide={wide}
          onOpen={(p) => {
            setSelected(p.id);
            setMode('slides');
          }}
        />
      ) : onStage.length ? (
        <StageSlides contest={contest} onStage={onStage} selected={selected} onSelect={setSelected} sizes={sizes} wide={wide} />
      ) : (
        <View style={st.empty}>
          <Text style={st.emptyTitle}>Personne en piste</Text>
          <Text style={st.emptyText}>La fiche du prochain candidat apparaît ici dès que son passage démarre.</Text>
        </View>
      )}
    </View>
  );
}

function Tab({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[st.tab, active && st.tabActive]}>
      <Text style={[st.tabText, active && { color: D.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

// ---------- Liste ----------

function Rows({
  contest,
  participants,
  onStage,
  sizes,
  wide,
  onOpen,
}: {
  contest: Contest;
  participants: Participant[];
  onStage: Participant[];
  sizes: SpeakerSizes;
  wide: boolean;
  onOpen: (p: Participant) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const marks = useScored(contest.id);
  const at = (s: Stage) => participants.filter((p) => stageOf(contest, marks, p) === s);
  // Celui qui s'installe déjà passe en tête.
  const waiting = at('arrived').sort((a, b) => Number(!!runningTimer(contest, b)) - Number(!!runningTimer(contest, a)));
  const done = at('done').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const results = contest.resultsPublished ? (contest.publishedResults ?? []) : null;
  const max = maxTotal(contest);
  const table = (p: Participant) => contest.tables.find((t) => t.id === p.tableId)?.name ?? '';
  const placeName = (p: Participant) => allPlaces(contest).find((t) => t.id === placeNow(contest, p))?.name ?? '';
  // Après la piste : d'abord les étapes d'après le chrono, puis celles d'avant.
  const steps = stepsOf(contest).map((step, i) => ({ step, i }));
  const others = [...steps.slice(clockIndex(contest) + 1), ...steps.slice(0, clockIndex(contest))];
  const line = (p: Participant) => filledFields(contest, p, 'showToSpeaker').join(' · ');
  const icons = (p: Participant) => iconFields(contest, p, 'showToSpeaker');
  const col = wide ? { flex: 1, gap: space.xl } : { gap: space.xl };

  return (
    <ScrollView contentContainerStyle={[{ padding: space.lg, paddingBottom: bottom + space.xxl, gap: space.xl }, wide && { flexDirection: 'row' }]}>
      <View style={col}>
        <Section title="En piste" count={onStage.length} empty="Personne en piste">
          {onStage.map((p) => (
            <PersonRow
              key={p.id}
              live
              sizes={sizes}
              bib={p.bib}
              name={p.name}
              info={line(p)}
              icons={icons(p)}
              side={table(p)}
              clock={<StageClock dark contest={contest} p={p} size={sizes.rowInfo} />}
              onPress={() => onOpen(p)}
            />
          ))}
        </Section>
        {others.map(({ step, i }) => {
          const here = atStep(contest, marks, participants, i);
          return (
            <Section key={step.id} title={step.name} count={here.length} empty="Personne à cette étape">
              {here.map((p) => (
                <PersonRow key={p.id} sizes={sizes} bib={p.bib} name={p.name} info={line(p)} icons={icons(p)} side={placeName(p)} clock={<RunningClock dark contest={contest} p={p} size={sizes.rowInfo} />} />
              ))}
            </Section>
          );
        })}
        <Section title="À suivre" count={waiting.length} empty="Personne en attente">
          {waiting.map((p) => (
            <PersonRow key={p.id} sizes={sizes} bib={p.bib} name={p.name} info={line(p)} icons={icons(p)} side={table(p)} clock={<RunningClock dark contest={contest} p={p} size={sizes.rowInfo} />} />
          ))}
        </Section>
      </View>
      <View style={col}>
        {results && (
          <Section title="Résultats" empty="Aucun résultat publié">
            {results.map((r) => (
              <PersonRow
                key={`${r.rank}-${r.bib}`}
                sizes={sizes}
                bib={`${r.rank}.`}
                name={r.name}
                info={`Numéro ${r.bib}`}
                side={`${fmt(r.total)} / ${max}`}
                sideColor={D.success}
              />
            ))}
          </Section>
        )}
        <Section title={`Terminés sur ${participants.length}`} count={done.length} empty="Aucun passage terminé">
          {done.slice(0, 5).map((p) => (
            <PersonRow key={p.id} sizes={sizes} bib={p.bib} name={p.name} info={line(p)} icons={icons(p)} side={table(p)} />
          ))}
          {done.length > 5 && <Text style={st.more}>Les 5 derniers sont affichés.</Text>}
        </Section>
      </View>
    </ScrollView>
  );
}

function Section({ title, count, empty, children }: { title: string; count?: number; empty: string; children: ReactNode }) {
  const isEmpty = Array.isArray(children) ? children.flat().filter(Boolean).length === 0 : !children;
  return (
    <View style={{ gap: space.sm }}>
      <Text accessibilityRole="header" style={st.section}>
        {title}
        {count !== undefined && ` : ${count}`}
      </Text>
      {isEmpty ? <Text style={st.emptyText}>{empty}</Text> : children}
    </View>
  );
}

function PersonRow({
  bib,
  name,
  info,
  icons = [],
  side,
  sideColor = D.muted,
  clock,
  sizes,
  live,
  onPress,
}: {
  bib: string | number;
  name: string;
  info: string;
  icons?: ParticipantField[];
  side: string;
  sideColor?: string;
  clock?: ReactNode;
  sizes: SpeakerSizes;
  live?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={onPress ? 'Ouvre la fiche' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [st.row, live && st.rowLive, pressed && { opacity: 0.7 }]}>
      <View style={[st.bibBox, { minWidth: sizes.rowNumberBox, height: sizes.rowNumberBox }, live && { backgroundColor: D.accent }]}>
        <Text style={[st.bib, { fontSize: sizes.rowNumber }, live && { color: D.onAccent }]}>{bib || '–'}</Text>
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text style={[st.rowName, { fontSize: sizes.row }]}>{softName(name)}</Text>
        {!!info && <Text style={[st.rowInfo, { fontSize: sizes.rowInfo, lineHeight: sizes.rowInfo * 1.4 }]}>{info}</Text>}
        <FieldIcons dark labels fields={icons} size={sizes.rowInfo} />
        {!!side && <Text style={[st.rowSide, { color: sideColor, fontSize: sizes.rowInfo }]}>{side}</Text>}
        {clock}
      </View>
      {onPress && <Icon name="right" size={24} color={D.accent} />}
    </Pressable>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg },
  top: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md },
  tabs: { flexDirection: 'row', backgroundColor: D.card, borderRadius: radius.lg, padding: space.xs, gap: space.xs, width: '100%', maxWidth: 560, alignSelf: 'center' },
  tab: { flex: 1, minHeight: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: D.accent },
  tabText: { color: D.text, fontSize: 19, fontWeight: '800' },
  message: { backgroundColor: D.live, borderRadius: radius.lg, padding: space.lg },
  messageText: { color: D.onLive, fontSize: 24, fontWeight: '700' },
  section: { color: D.accent, fontSize: 20, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: D.card, borderRadius: radius.lg, borderWidth: 1, borderColor: D.border, padding: space.md },
  rowLive: { borderColor: D.accent, borderWidth: 2, backgroundColor: D.accentSoft },
  bibBox: { borderRadius: radius.md, backgroundColor: D.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  bib: { color: D.text, fontWeight: '900' },
  rowName: { color: D.text, fontWeight: '800' },
  rowInfo: { color: D.sub },
  rowSide: { fontWeight: '700' },
  more: { color: D.muted, fontSize: 17 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md },
  emptyTitle: { color: D.text, fontSize: 32, fontWeight: '900', textAlign: 'center' },
  emptyText: { color: D.muted, fontSize: 19, lineHeight: 27 },
});
