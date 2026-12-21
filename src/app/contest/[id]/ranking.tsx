import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, Chip, Empty, Muted, NoAccess, Progress, Row, Screen, T } from '@/components/ui';
import { useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { fmt, maxTotal, ranking, roleMax, toPoints } from '@/lib/scoring';
import { C, font } from '@/theme/tokens';

export default function Ranking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const scores = useScores(id, undefined, isOrg);
  const [category, setCategory] = useState<string | undefined>();
  const [open, setOpen] = useState<string | null>(null);

  const categories = useMemo(
    () => [...new Set(participants.map((p) => p.category).filter(Boolean))].sort(),
    [participants],
  );
  const rows = useMemo(
    () => (contest ? ranking(contest, participants, scores, category) : []),
    [contest, participants, scores, category],
  );

  if (!isOrg) return <NoAccess />;
  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;
  const max = maxTotal(contest);

  return (
    <Screen>
      {categories.length > 0 && (
        <Row wrap>
          <Chip label="Toutes catégories" active={!category} onPress={() => setCategory(undefined)} />
          {categories.map((c) => (
            <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
          ))}
        </Row>
      )}
      <Muted>
        Total sur {fmt(max)} pts. Quand plusieurs juges ont le même type, leurs notes sont moyennées.
      </Muted>
      {rows.length === 0 && (
        <Empty icon="trophy" title="Aucune note pour l'instant" text="Le classement se remplit dès qu'un juge valide." />
      )}
      {rows.map((r) => {
        const detail = scores.filter((s) => s.participantId === r.participant.id && s.tableId === r.participant.tableId);
        return (
          <Card key={r.participant.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '800', flex: 1 }}>
                {r.rank}. {r.participant.name}
              </T>
              <Row>
                {!r.complete && <Badge label={`${r.received}/${r.expected} juges`} tone="warning" />}
                <T style={{ fontSize: font.xl, lineHeight: 30, fontWeight: '800', color: C.success }}>{fmt(r.total)}</T>
              </Row>
            </Row>
            <Progress value={r.total ?? 0} max={max} tone="success" />
            <Muted>{[`Dossard ${r.participant.bib}`, r.participant.club, r.participant.category].filter(Boolean).join(' · ')}</Muted>
            <Muted>
              {r.perRole
                .map((pr) => `${pr.role.name} ${fmt(pr.average)}/${fmt(roleMax(pr.role))}`)
                .join('  ·  ')}
            </Muted>
            <Button
              title={open === r.participant.id ? 'Masquer le détail' : 'Voir le détail par juge'}
              variant="secondary"
              onPress={() => setOpen(open === r.participant.id ? null : r.participant.id)}
            />
            {open === r.participant.id &&
              detail.map((s) => {
                const role = contest.roles.find((x) => x.id === s.roleId);
                return (
                  <View key={s.id} style={{ paddingVertical: 4 }}>
                    <T style={{ fontWeight: '700' }}>
                      {role?.name} · {s.judgeName} : {fmt(s.points)} pts
                    </T>
                    <Muted>
                      {role?.criteria
                        .map((c) =>
                          c.kind === 'bool'
                            ? `${c.name} ${s.values[c.id] === 100 ? 'Oui' : s.values[c.id] === 0 ? 'Non' : '–'} (${fmt(toPoints(c, s.values[c.id]))})`
                            : `${c.name} ${s.values[c.id] ?? '–'}/100 (${fmt(toPoints(c, s.values[c.id]))})`,
                        )
                        .join(' · ')}
                    </Muted>
                  </View>
                );
              })}
          </Card>
        );
      })}
    </Screen>
  );
}
