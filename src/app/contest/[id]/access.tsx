import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import { Alert, View } from 'react-native';

import { Badge, Button, C, Card, H2, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { missingCodes } from '@/lib/access';
import { qrPayload } from '@/lib/useJoin';
import { useBackend, useCodes, useContest, useMyAccess } from '@/lib/BackendContext';
import { newCode, ROLE_LABELS, type AccessCode, type AccessRole } from '@/lib/types';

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
      <Card>
        <H2>Codes d'accès</H2>
        <Muted>
          Donne à chaque personne son code ou fais-lui scanner le QR code. Elle le fait une fois sur sa tablette et ne voit
          que les écrans de son rôle : le juge ne note que pour son siège, l'accueil gère les arrivées sans voir les
          notes, le speaker et l'affichage public ne voient aucune note.
        </Muted>
        {missing.length > 0 && (
          <Button
            title={`Créer les ${missing.length} code(s) manquant(s)`}
            onPress={() => backend.addCodes(id, missing)}
          />
        )}
      </Card>

      {sorted.map((c) => (
        <Card key={c.code}>
          <Row style={{ justifyContent: 'space-between' }} wrap>
            <View style={{ flexShrink: 1, gap: 4 }}>
              <Badge label={ROLE_LABELS[c.role]} color={c.role === 'organizer' ? C.live : C.primary} />
              <T>{c.label}</T>
            </View>
            <T style={{ fontSize: 30, fontWeight: '900', letterSpacing: 4 }}>{c.code}</T>
          </Row>
          {qr === c.code && (
            <View style={{ alignItems: 'center', padding: 16, backgroundColor: '#fff', borderRadius: 12 }}>
              <QRCode value={qrPayload(c.code)} size={220} />
            </View>
          )}
          <Row wrap>
            <Button
              title={qr === c.code ? 'Masquer le QR code' : 'Afficher le QR code'}
              variant="secondary"
              onPress={() => setQr(qr === c.code ? null : c.code)}
            />
            <Button title="Changer le code" variant="ghost" onPress={() => regenerate(c)} />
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
