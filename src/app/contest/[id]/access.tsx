import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import { Alert, View } from 'react-native';

import { Badge, Button, Card, IconButton, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { missingCodes } from '@/lib/access';
import { qrPayload } from '@/lib/useJoin';
import { useBackend, useCodes, useContest, useMyAccess } from '@/lib/BackendContext';
import { newCode, ROLE_LABELS, type AccessCode, type AccessRole } from '@/lib/types';
import { font } from '@/theme/tokens';

const ORDER: AccessRole[] = ['organizer', 'reception', 'speaker', 'public', 'judge'];

export default function Access() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const contest = useContest(id);
  const codes = useCodes(id, isOrg);
  const [qr, setQr] = useState<string | null>(null);

  if (!isOrg) return <NoAccess />;
  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;

  const missing = missingCodes(contest, codes);
  // Codes de sièges qui n'existent plus (table ou siège supprimé).
  const orphan = codes.filter(
    (c) => c.role === 'judge' && !contest.tables.some((t) => t.id === c.tableId && contest.seats.some((s) => s.id === c.seatId)),
  );
  const sorted = [...codes]
    .filter((c) => !orphan.includes(c))
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.label.localeCompare(b.label));

  const regenerate = (c: AccessCode) =>
    Alert.alert(
      'Changer ce code ?',
      `L'ancien code ${c.code} ne marchera plus. Les tablettes qui l'utilisent devront saisir le nouveau.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Changer',
          style: 'destructive',
          onPress: async () => {
            await backend.deleteCode(id, c.code);
            await backend.addCodes(id, [{ ...c, code: newCode(), createdAt: Date.now() }]);
          },
        },
      ],
    );

  return (
    <Screen>
      <Muted>
        Donne à chaque personne son code, ou fais-lui scanner le QR code. Elle ne le fait qu'une fois et ne voit que les
        écrans de son rôle.
      </Muted>
      {missing.length > 0 && (
        <Button
          big
          icon="plus"
          title={missing.length > 1 ? `Créer les ${missing.length} codes manquants` : 'Créer le code manquant'}
          onPress={() => backend.addCodes(id, missing)}
        />
      )}

      {sorted.map((c) => (
        <Card key={c.code}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Badge label={ROLE_LABELS[c.role]} tone={c.role === 'organizer' ? 'danger' : 'primary'} />
              {c.role === 'judge' && <Muted>{c.label}</Muted>}
              <T
                style={{ fontFamily: 'monospace', fontSize: font.xxl, lineHeight: 42, fontWeight: '700', letterSpacing: 4 }}>
                {c.code}
              </T>
            </View>
          </Row>
          {qr === c.code && (
            <View style={{ alignItems: 'center', padding: 16 }}>
              <QRCode value={qrPayload(c.code)} size={240} />
            </View>
          )}
          <Row>
            <Button
              style={{ flex: 1 }}
              icon="scan"
              title={qr === c.code ? 'Masquer le QR code' : 'Afficher le QR code'}
              variant="secondary"
              onPress={() => setQr(qr === c.code ? null : c.code)}
            />
            <IconButton icon="refresh" label={`Changer le code ${c.label}`} onPress={() => regenerate(c)} />
          </Row>
        </Card>
      ))}

      {orphan.length > 0 && (
        <Card>
          <Muted>{orphan.length} ancien(s) code(s) de juge ne correspondent plus à un siège.</Muted>
          <Button
            title="Les supprimer"
            variant="danger"
            onPress={() => orphan.forEach((c) => backend.deleteCode(id, c.code))}
          />
        </Card>
      )}
    </Screen>
  );
}
