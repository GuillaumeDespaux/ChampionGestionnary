import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { NoAccess } from '@/components/ui';
import { useContest, useMyAccess, useParticipants } from '@/lib/BackendContext';
import { D } from '@/theme/tokens';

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
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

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
  const time = (min: number) =>
    new Date(now + min * 60000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <ScrollView style={st.root} contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text style={st.title}>{contest.name}</Text>
      <Text style={st.sub}>
        Passages terminés : {participants.filter((p) => p.status === 'done').length} / {participants.length} · durée
        moyenne d'un passage : {Math.round(slot)} min
      </Text>

      <View style={st.panel}>
        <Text style={st.label}>EN PISTE</Text>
        {onStage.length === 0 && <Text style={st.sub}>Personne en piste pour le moment</Text>}
        {onStage.map((p) => (
          <Text key={p.id} style={st.big}>
            #{p.bib} {p.name}
            {contest.tables.length > 1 ? `  ·  ${contest.tables.find((t) => t.id === p.tableId)?.name ?? ''}` : ''}
          </Text>
        ))}
      </View>

      <View style={st.panel}>
        <Text style={st.label}>PROCHAINS PASSAGES (HORAIRE ESTIMÉ)</Text>
        {queue.length === 0 && <Text style={st.sub}>Aucun passage prévu</Text>}
        {queue.slice(0, 15).map((p, i) => {
          const wait = Math.floor(i / tablesCount) * slot + (onStage.length ? slot / 2 : 0);
          return (
            <View key={p.id} style={st.row}>
              <Text style={st.name}>
                #{p.bib} {p.name}
                {p.status === 'registered' ? <Text style={st.muted}>  (pas encore arrivé)</Text> : null}
              </Text>
              <Text style={st.time}>~ {time(wait)}</Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: D.bg },
  title: { color: D.text, fontSize: 34, fontWeight: '900' },
  sub: { color: D.sub, fontSize: 20 },
  panel: { backgroundColor: D.card, borderRadius: 16, padding: 18, gap: 6, borderWidth: 1, borderColor: D.border },
  label: { color: D.accent, fontSize: 18, fontWeight: '800', letterSpacing: 1 },
  big: { color: D.text, fontSize: 36, fontWeight: '900' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 8 },
  name: { color: D.text, fontSize: 24, flexShrink: 1 },
  muted: { color: D.muted, fontSize: 18 },
  time: { color: D.time, fontSize: 24, fontWeight: '800' },
});
