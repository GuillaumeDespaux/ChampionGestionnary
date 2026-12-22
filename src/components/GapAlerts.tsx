import { useDevicePref } from '@/lib/BackendContext';
import { judgeGaps } from '@/lib/gaps';
import { fmt } from '@/lib/scoring';
import { softName } from '@/lib/softName';
import type { Contest, Participant, Score } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, H2, Muted, T } from './ui';

/** Écarts entre juges pas encore vus. À n'afficher que chez l'organisateur. */
export function GapAlerts({ contest, participants, scores }: { contest: Contest; participants: Participant[]; scores: Score[] }) {
  const [seen, setSeen] = useDevicePref<string[]>(`gaps.${contest.id}`, []);
  const list = judgeGaps(contest, participants, scores).filter((g) => !seen.includes(g.key));
  if (!list.length) return null;
  return (
    <Card style={{ backgroundColor: C.warningSoft }}>
      <H2>Écart entre juges ({list.length})</H2>
      <Muted>Visible par toi seulement. Les juges ne sont pas prévenus.</Muted>
      {list.slice(0, 5).map((g) => (
        <Card key={g.key}>
          <T style={{ fontWeight: '700' }}>
            {g.participant.bib}. {softName(g.participant.name)} · {g.roleName}
          </T>
          <T style={{ color: C.warningText }}>
            {g.judge ? `${softName(g.judge)} est à ${g.gap} points des autres (sur 100)` : `${g.gap} points d'écart (sur 100)`}
          </T>
          <Muted>{g.marks.map((m) => `${softName(m.judge)} ${fmt(m.value, 0)}`).join(' · ')}</Muted>
          <Button title="Vu" icon="check" variant="secondary" onPress={() => setSeen([...seen, g.key])} />
        </Card>
      ))}
      {list.length > 5 && <Muted>Et {list.length - 5} de plus après celles-ci.</Muted>}
    </Card>
  );
}
