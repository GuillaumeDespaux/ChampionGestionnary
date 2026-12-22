import { View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { byPassage, isWaiting, movePassage } from '@/lib/passage';
import { softName } from '@/lib/softName';
import { STATUS_LABELS, type Contest, type Participant } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, H2, IconButton, Muted, NumberBox, Row, T } from './ui';

/** Ordre de passage de ceux qui attendent. Le speaker et l'affichage public le suivent. */
export function OrderEditor({ contest, participants, onClose }: { contest: Contest; participants: Participant[]; onClose: () => void }) {
  const backend = useBackend();
  const list = participants.filter(isWaiting).sort(byPassage);
  const move = (id: string, to: number) => backend.updateParticipants(contest.id, movePassage(participants, id, to));
  const manual = list.some((p) => p.order !== undefined && p.order !== null);
  const table = (p: Participant) => (contest.tables.length > 1 ? (contest.tables.find((t) => t.id === p.tableId)?.name ?? 'Aucune table') : '');
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Ordre de passage</H2>
        <IconButton icon="close" label="Fermer l'ordre de passage" onPress={onClose} />
      </Row>
      <Muted>Le speaker et l'affichage public suivent cet ordre. Le numéro des candidats ne change pas.</Muted>
      {list.length === 0 && <Muted>Personne n'attend son passage.</Muted>}
      {list.map((p, i) => (
        <Row key={p.id} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 8 }}>
          <NumberBox value={p.bib} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '700' }}>{softName(p.name)}</T>
            <Muted>{[`${i + 1}${i ? 'e' : 'er'}`, table(p), STATUS_LABELS[p.status]].filter(Boolean).join(' · ')}</Muted>
          </View>
          {i > 0 && <IconButton icon="up" tone="primary" label={`Avancer ${p.name}`} onPress={() => move(p.id, i - 1)} />}
          {i < list.length - 1 && <IconButton icon="down" tone="primary" label={`Reculer ${p.name}`} onPress={() => move(p.id, i + 1)} />}
        </Row>
      ))}
      {manual && (
        <Button
          title="Revenir à l'ordre des numéros"
          icon="undo"
          variant="secondary"
          onPress={() => {
            const sorted = [...list].sort((a, b) => a.bib - b.bib);
            backend.updateParticipants(contest.id, sorted.map((p, i) => ({ id: p.id, patch: { order: i + 1 } })));
          }}
        />
      )}
    </Card>
  );
}
