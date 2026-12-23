import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NoAccess, useLayout } from '@/components/ui';
import { useContest, useMyAccess, useParticipants, useScored } from '@/lib/BackendContext';
import { atStep, stageLabel, stageOf } from '@/lib/passage';
import { allPlaces, clockIndex, placeNow, stepsOf } from '@/lib/phases';
import { softName } from '@/lib/softName';
import { runningTimer } from '@/lib/timers';
import { D, radius, space } from '@/theme/tokens';

const DEFAULT_SLOT_MIN = 15;

/**
 * Affichage public (écran d'accueil de la salle) : qui passe, qui suit, estimation des horaires.
 * Aucune note ni classement.
 */
export default function PublicScreen() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const access = useMyAccess(id);
  const { tablet, split } = useLayout();
  const { bottom } = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const marks = useScored(id);

  if (!access) return <NoAccess />;
  if (!contest) return <View style={st.root} />;

  // Durée moyenne d'un passage, mesurée sur les passages terminés (sinon 15 min par défaut).
  const durations = participants
    .filter((p) => p.status === 'done' && p.startedAt && p.endedAt)
    .map((p) => (p.endedAt! - p.startedAt!) / 60000);
  const slot = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : DEFAULT_SLOT_MIN;
  const tablesCount = Math.max(1, contest.tables.length);

  const onStage = participants.filter((p) => p.status === 'ongoing');
  const queue = participants.filter((p) => p.status === 'arrived' || p.status === 'registered');
  const after = stepsOf(contest).flatMap((step, i) => (i > clockIndex(contest) ? [{ step, here: atStep(contest, marks, participants, i) }] : []));
  const time = (min: number) =>
    new Date(now + min * 60000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const big = split ? 40 : tablet ? 34 : 26;
  const small = split ? 28 : tablet ? 25 : 20;
  const table = (tid: string | null) => (contest.tables.length > 1 ? (contest.tables.find((t) => t.id === tid)?.name ?? '') : '');
  const column = split ? { flex: 1, minWidth: 0 } : null;

  return (
    <ScrollView style={st.root} contentContainerStyle={{ padding: tablet ? space.xl : space.lg, paddingBottom: bottom + space.xl, gap: space.xl }}>
      <View style={{ gap: space.xs }}>
        <Text accessibilityRole="header" style={[st.title, { fontSize: big }]}>{contest.name}</Text>
        <Text style={[st.sub, { fontSize: tablet ? 20 : 17 }]}>
          {participants.filter((p) => stageOf(contest, marks, p) === 'done').length} candidats terminés sur {participants.length} · environ {Math.round(slot)} min par passage
        </Text>
      </View>

      <View style={{ flexDirection: split ? 'row' : 'column', gap: space.xl }}>
        <View style={[{ gap: space.md }, column]}>
          <Text accessibilityRole="header" style={st.label}>En piste</Text>
          {onStage.length === 0 && <Text style={st.sub}>Personne en piste pour le moment</Text>}
          {onStage.map((p) => (
            <View key={p.id} style={[st.row, st.live]}>
              <View style={[st.box, { minWidth: big * 1.9, height: big * 1.9, backgroundColor: D.accent }]}>
                <Text style={{ color: D.onAccent, fontSize: big, fontWeight: '900' }}>{p.bib}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[st.name, { fontSize: big, lineHeight: big * 1.2, fontWeight: '900' }]}>{softName(p.name)}</Text>
                {!!table(p.tableId) && <Text style={[st.sub, { fontSize: small }]}>{table(p.tableId)}</Text>}
              </View>
            </View>
          ))}
          {after.map(
            ({ step, here }) =>
              here.length > 0 && (
                <View key={step.id} style={{ gap: space.md, marginTop: space.md }}>
                  <Text accessibilityRole="header" style={st.label}>{step.name}</Text>
                  {here.map((p) => {
                    const at = step.apart ? allPlaces(contest).find((t) => t.id === placeNow(contest, p))?.name : table(p.tableId);
                    return (
                      <View key={p.id} style={st.row}>
                        <View style={[st.box, { minWidth: small * 1.9, height: small * 1.9 }]}>
                          <Text style={{ color: D.text, fontSize: small, fontWeight: '800' }}>{p.bib}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[st.name, { fontSize: small, lineHeight: small * 1.25 }]}>{softName(p.name)}</Text>
                          {!!at && <Text style={st.muted}>{at}</Text>}
                          {!!runningTimer(contest, p) && <Text style={st.muted}>{runningTimer(contest, p)!.name}</Text>}
                        </View>
                      </View>
                    );
                  })}
                </View>
              ),
          )}
        </View>

        <View style={[{ gap: space.md }, column]}>
          <Text accessibilityRole="header" style={st.label}>Prochains passages, heure estimée</Text>
          {queue.length === 0 && <Text style={st.sub}>Aucun passage prévu</Text>}
          {queue.slice(0, 15).map((p, i) => {
            const wait = Math.floor(i / tablesCount) * slot + (onStage.length ? slot / 2 : 0);
            return (
              <View key={p.id} style={st.row}>
                <View style={[st.box, { minWidth: small * 1.9, height: small * 1.9 }]}>
                  <Text style={{ color: D.text, fontSize: small, fontWeight: '800' }}>{p.bib}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[st.name, { fontSize: small, lineHeight: small * 1.25 }]}>{softName(p.name)}</Text>
                  {p.status === 'registered' && <Text style={st.muted}>Pas encore arrivé</Text>}
                  {!!runningTimer(contest, p) && <Text style={st.muted}>{runningTimer(contest, p)!.name}</Text>}
                  {stageOf(contest, marks, p) === 'prep' && <Text style={st.muted}>{stageLabel(contest, marks, p)}{table(p.tableId) ? `, ${table(p.tableId)}` : ''}</Text>}
                </View>
                <Text style={[st.time, { fontSize: small }]}>{time(wait)}</Text>
              </View>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg },
  title: { color: D.text, fontWeight: '900' },
  sub: { color: D.sub, fontSize: 18 },
  label: { color: D.accent, fontSize: 20, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: D.card, borderRadius: radius.lg, borderWidth: 1, borderColor: D.border, padding: space.md },
  live: { borderColor: D.accent, borderWidth: 2, backgroundColor: D.accentSoft },
  box: { borderRadius: radius.md, backgroundColor: D.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  name: { color: D.text, fontWeight: '700' },
  muted: { color: D.muted, fontSize: 16 },
  time: { color: D.time, fontWeight: '800' },
});
