import { useState } from 'react';

import { DEFAULT_GAP } from '@/lib/gaps';
import { DEFAULT_RECENT } from '@/lib/recent';
import { tieLabel } from '@/lib/scoring';
import type { Contest } from '@/lib/types';
import { C } from '@/theme/tokens';

import { NumberField } from './GridEditor';
import { Button, Card, Chip, H2, IconButton, Label, Muted, Row, T } from './ui';

type Patch = Partial<Pick<Contest, 'tieBreak' | 'gapAlert' | 'recentMarks'>>;

/** Départage des égalités et alerte d'écart entre juges. */
export function RankingRules({ contest, onChange }: { contest: Contest; onChange: (patch: Patch) => void }) {
  const [criteria, setCriteria] = useState(false);
  const keys = (contest.tieBreak ?? []).filter((k) => tieLabel(contest, k));
  const set = (tieBreak: string[]) => onChange({ tieBreak });
  const swap = (i: number) => set(keys.map((k, j) => (j === i ? keys[i + 1] : j === i + 1 ? keys[i] : k)));
  const roles = contest.roles.map((r) => `role:${r.id}`).filter((k) => !keys.includes(k));
  const items = contest.roles.flatMap((r) => r.criteria.map((c) => `crit:${c.id}`)).filter((k) => !keys.includes(k));
  const add = (k: string) => <Chip key={k} active={false} label={`+ ${tieLabel(contest, k)}`} onPress={() => set([...keys, k])} />;
  return (
    <Card>
      <H2>Égalités, écarts et repères</H2>
      <Label>En cas d'égalité, départager dans cet ordre</Label>
      {keys.length === 0 && <Muted>Rien pour l'instant : deux candidats au même total ont le même rang.</Muted>}
      {keys.map((k, i) => (
        <Row key={k} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 8 }}>
          <T style={{ flex: 1, fontWeight: '700' }}>
            {i + 1}. {tieLabel(contest, k)}
          </T>
          {i > 0 && <IconButton icon="up" tone="primary" label={`Monter ${tieLabel(contest, k)}`} onPress={() => swap(i - 1)} />}
          {i < keys.length - 1 && <IconButton icon="down" tone="primary" label={`Descendre ${tieLabel(contest, k)}`} onPress={() => swap(i)} />}
          <IconButton icon="trash" tone="danger" label={`Retirer ${tieLabel(contest, k)}`} onPress={() => set(keys.filter((x) => x !== k))} />
        </Row>
      ))}
      {roles.length > 0 && <Row wrap>{roles.map(add)}</Row>}
      {items.length > 0 && (
        <>
          <Button title={criteria ? 'Masquer les critères' : 'Départager par un critère'} icon={criteria ? 'up' : 'down'} variant="secondary" onPress={() => setCriteria(!criteria)} />
          {criteria && <Row wrap>{items.map(add)}</Row>}
        </>
      )}
      <NumberField label="Me prévenir si un juge est loin des autres, écart sur 100 (0 = jamais)" value={contest.gapAlert ?? DEFAULT_GAP} onChange={(gapAlert) => onChange({ gapAlert })} />
      <Muted>L'alerte n'apparaît que chez l'organisateur, quand au moins deux juges du même type ont noté le candidat.</Muted>
      <NumberField label="Dernières notes qu'un juge revoit en notant (0 = aucune)" value={contest.recentMarks ?? DEFAULT_RECENT} onChange={(recentMarks) => onChange({ recentMarks: Math.floor(recentMarks) })} />
      <Muted>Le juge voit seulement ses propres notes et leur moyenne par critère, sur 100. Jamais celles des autres juges, ni les points.</Muted>
    </Card>
  );
}
