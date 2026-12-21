import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { C } from '@/components/ui';
import { useContest, useParticipants, useScores } from '@/lib/BackendContext';
import { fmt, maxTotal, ranking } from '@/lib/scoring';
import type { Participant } from '@/lib/types';

/**
 * Écran pensé pour une tablette en paysage, lisible de loin, 100 % lecture seule.
 * Le speaker ne voit JAMAIS les notes pendant le concours : seulement les infos des participants
 * (en piste, à suivre, derniers passages) et le message de la régie. Le classement n'apparaît
 * que lorsque la régie l'a publié (bouton « Publier » sur l'écran du concours).
 */
export default function Speaker() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const scores = useScores(id);
  const { width } = useWindowDimensions();
  const wide = width > 800;

  const top = useMemo(
    () => (contest ? ranking(contest, participants, scores).filter((r) => r.complete).slice(0, 10) : []),
    [contest, participants, scores],
  );
  const lastDone = useMemo(
    () =>
      participants
        .filter((p) => p.status === 'done')
        .sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
        .slice(0, 3),
    [participants],
  );

  if (!contest) return <View style={st.root} />;

  const max = maxTotal(contest);
  const waiting = participants.filter((p) => p.status === 'arrived');
  const nextFor = (tableId: string) => waiting.find((p) => p.tableId === tableId || p.tableId === null);
  const line = (p: Participant) => [p.club, p.category].filter(Boolean).join(' · ');

  return (
    <ScrollView style={st.root} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <View style={st.header}>
        <Text style={st.title}>{contest.name}</Text>
        <Text style={st.counts}>
          Arrivés {waiting.length} · En piste {participants.filter((p) => p.status === 'ongoing').length} · Terminés{' '}
          {participants.filter((p) => p.status === 'done').length} / {participants.length}
        </Text>
      </View>

      {!!contest.speakerMessage && (
        <View style={st.message}>
          <Text style={st.messageText}>📣 {contest.speakerMessage}</Text>
        </View>
      )}

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14, flexWrap: wide ? 'wrap' : 'nowrap' }}>
        {contest.tables.map((t) => {
          const onStage = participants.find((p) => p.status === 'ongoing' && p.tableId === t.id);
          const next = nextFor(t.id);
          return (
            <View key={t.id} style={[st.panel, { alignSelf: 'stretch' }, wide && { flex: 1, minWidth: 360 }]}>
              <Text style={st.panelLabel}>{t.name.toUpperCase()} · EN PISTE</Text>
              {onStage ? (
                <>
                  <Text style={st.bigName}>
                    #{onStage.bib} {onStage.name}
                  </Text>
                  <Text style={st.sub}>{line(onStage)}</Text>
                </>
              ) : (
                <Text style={st.sub}>Personne en piste</Text>
              )}
              <View style={st.sep} />
              <Text style={st.panelLabel}>À SUIVRE</Text>
              <Text style={st.nextName}>{next ? `#${next.bib} ${next.name}` : '—'}</Text>
              {next && <Text style={st.sub}>{line(next)}</Text>}
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14, flexWrap: wide ? 'wrap' : 'nowrap' }}>
        <View style={[st.panel, { alignSelf: 'stretch' }, wide && { flex: 1 }]}>
          <Text style={st.panelLabel}>DERNIERS PASSAGES</Text>
          {lastDone.length === 0 && <Text style={st.sub}>—</Text>}
          {lastDone.map((p) => (
            <View key={p.id} style={st.row}>
              <Text style={st.rowName}>
                #{p.bib} {p.name}
              </Text>
              <Text style={st.small}>{line(p)}</Text>
            </View>
          ))}
        </View>

        {contest.resultsPublished && (
          <View style={[st.panel, { alignSelf: 'stretch' }, wide && { flex: 1 }]}>
            <Text style={st.panelLabel}>RÉSULTATS</Text>
            {top.length === 0 && <Text style={st.sub}>—</Text>}
            {top.map((r) => (
              <View key={r.participant.id} style={st.row}>
                <Text style={st.rowName}>
                  {r.rank}. {r.participant.name}
                </Text>
                <Text style={st.rowScore}>
                  {fmt(r.total)} / {max}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#020617' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { color: C.text, fontSize: 30, fontWeight: '900' },
  counts: { color: C.muted, fontSize: 18 },
  message: { backgroundColor: C.live, borderRadius: 14, padding: 16 },
  messageText: { color: '#fff', fontSize: 24, fontWeight: '700' },
  panel: { backgroundColor: C.card, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: C.border, gap: 4 },
  panelLabel: { color: C.warning, fontSize: 14, fontWeight: '800', letterSpacing: 1.5 },
  bigName: { color: C.text, fontSize: 40, fontWeight: '900' },
  nextName: { color: C.text, fontSize: 26, fontWeight: '700' },
  sub: { color: '#CBD5E1', fontSize: 20 },
  sep: { height: 1, backgroundColor: C.border, marginVertical: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 8 },
  rowName: { color: C.text, fontSize: 22, flexShrink: 1 },
  rowScore: { color: C.success, fontSize: 22, fontWeight: '800' },
  small: { color: C.muted, fontSize: 14 },
});
