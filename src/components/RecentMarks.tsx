import { useState } from 'react';
import { View } from 'react-native';

import { PATH_SEP } from '@/lib/grid';
import { markText } from '@/lib/recent';
import { softName } from '@/lib/softName';
import type { JuryRole, Participant, Score } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, Muted, NumberBox, Row, T } from './ui';

/** Les dernières notes du juge, candidat par candidat, pour rester régulier. À lire seulement. */
export function RecentMarks({ role, recent, participants }: { role: JuryRole; recent: Score[]; participants: Participant[] }) {
  const [open, setOpen] = useState(false);
  if (!recent.length) return null;
  return (
    <Card>
      <Button
        title={recent.length > 1 ? `Mes ${recent.length} dernières notes` : 'Ma dernière note'}
        icon={open ? 'up' : 'down'}
        variant="secondary"
        onPress={() => setOpen(!open)}
      />
      {open && <Muted>De la plus récente à la plus ancienne. Toi seul et l&apos;organisateur les voyez.</Muted>}
      {open &&
        recent.map((s) => {
          const p = participants.find((x) => x.id === s.participantId);
          return (
            <View key={s.id} style={{ gap: 6, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
              <Row>
                {p && <NumberBox value={p.bib} />}
                <T style={{ flex: 1, fontWeight: '700' }}>{p ? softName(p.name) : 'Candidat supprimé'}</T>
              </Row>
              {role.criteria.map((c) => (
                <Row key={c.id} style={{ justifyContent: 'space-between' }}>
                  <Muted style={{ flex: 1 }}>{[...c.group.split(PATH_SEP).filter(Boolean), c.name].join(PATH_SEP)}</Muted>
                  <T style={{ fontWeight: '700' }}>{markText(c, s.values[c.id])}</T>
                </Row>
              ))}
            </View>
          );
        })}
    </Card>
  );
}
