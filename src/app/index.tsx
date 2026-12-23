import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import type { IconName } from '@/components/Icon';
import { DeviceNumber } from '@/components/DeviceNumber';
import { Badge, Button, Card, Field, H1, H2, IconButton, Muted, NavCard, Row, Screen, Split, Stepper, Label } from '@/components/ui';
import { expectedCodes, homeRoute } from '@/lib/access';
import { useJoin } from '@/lib/useJoin';
import { useBackend, useBackendCtx, useContest } from '@/lib/BackendContext';
import { buildContest, MAX_TABLES } from '@/lib/newContest';
import { CONTEST_STATUS_LABELS, newCode, ROLE_LABELS, type AccessRole, type Membership } from '@/lib/types';
import { compareVersions } from '@/lib/compareVersions';
import { APP_VERSION } from '@/lib/version';
import { font, space } from '@/theme/tokens';

export default function Home() {
  const backend = useBackend();
  const { settings, connectionError, memberships, addMembership } = useBackendCtx();
  const [code, setCode] = useState('');
  const { join: joinWith, joining } = useJoin();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [tables, setTables] = useState(1);
  const [busy, setBusy] = useState(false);
  // Créer un concours demande un code créateur, saisi une fois par appareil.
  const [askCreator, setAskCreator] = useState(false);
  const [creatorCode, setCreatorCode] = useState('');
  // Bouton de synchro : seulement après un appui long sur la version.
  const [showSync, setShowSync] = useState(false);

  const join = async () => {
    if (await joinWith(code)) setCode('');
  };

  const run = async (title: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      Alert.alert(title, e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const openCreate = () =>
    run('Création impossible', async () => {
      if (await backend.isCreator()) setShowCreate(true);
      else setAskCreator(true);
    });

  const sendCreatorCode = () =>
    run('Vérification impossible', async () => {
      if (await backend.becomeCreator(creatorCode.trim())) {
        setCreatorCode('');
        setAskCreator(false);
        setShowCreate(true);
      } else Alert.alert('Code créateur refusé', "Vérifie le code, majuscules et minuscules comprises. C'est l'organisateur principal qui le donne.");
    });

  const create = async () => {
    setBusy(true);
    try {
      const data = buildContest(name.trim(), discipline.trim(), tables);
      const m = await backend.createContest(data, (id) =>
        expectedCodes({ ...data, id }).map((c) => ({ ...c, code: newCode(), createdAt: Date.now() })),
      );
      await addMembership(m);
      setName('');
      setDiscipline('');
      setTables(1);
      setShowCreate(false);
      // Il ne manque que la grille : on commence par elle. Le concours est dessous, pour y arriver après « Enregistrer ».
      router.push(`/contest/${m.contestId}`);
      router.push(`/contest/${m.contestId}/setup?tab=notation`);
    } catch (e) {
      Alert.alert('Création impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const synced = settings.mode === 'firebase' && !connectionError;

  const joinCard = (
    <Card>
        <H1>Rejoindre un concours</H1>
        <Muted>Scanne ton badge ou le QR code donné par l'organisateur, ou tape ton code.</Muted>
        <Button big icon="scan" title="Scanner le QR code" onPress={() => router.push('/scan')} />
        <Field
          label="Code à 6 caractères"
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase())}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          placeholder="ABC123"
          style={{ fontFamily: 'monospace', fontSize: font.xxl, letterSpacing: 8, textAlign: 'center', minHeight: 68 }}
        />
        <Button
          title="Rejoindre"
          variant="secondary"
          loading={joining}
          onPress={join}
          disabled={code.trim().length < 6}
        />
      </Card>
  );

  return (
    <Screen>
      <Split
        side={
          <>
            {memberships.length > 0 && <H2>Mes accès</H2>}
            {memberships.map((m) => (
              <AccessRow key={m.code} m={m} />
            ))}

            {joinCard}
          </>
        }>
        {synced && memberships.length > 0 && <DeviceNumber onlyIfEmpty />}

        {askCreator && !showCreate ? (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>Code créateur</H2>
              <IconButton icon="close" label="Fermer le code créateur" onPress={() => setAskCreator(false)} />
            </Row>
            <Muted>Seules les personnes qui ont ce code peuvent créer un concours. Il est demandé une seule fois sur cet appareil.</Muted>
            <Field
              label="Code créateur"
              value={creatorCode}
              onChangeText={setCreatorCode}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Button title="Valider le code" loading={busy} onPress={sendCreatorCode} disabled={creatorCode.trim().length < 8} />
          </Card>
        ) : !showCreate ? (
          <NavCard
            icon="plus"
            title="Créer un concours"
            sub={busy ? 'Vérification…' : "Pour l'organisateur"}
            onPress={() => !busy && openCreate()}
          />
        ) : (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>Nouveau concours</H2>
              <IconButton icon="close" label="Fermer le formulaire" onPress={() => setShowCreate(false)} />
            </Row>
            <Field label="Nom du concours" value={name} onChangeText={setName} placeholder="Championnat régional 2027" />
            <Field
              label="Discipline (facultatif)"
              value={discipline}
              onChangeText={setDiscipline}
              placeholder="Mécanique, coiffure, pâtisserie…"
            />
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <Label>Nombre de tables de jury</Label>
              </View>
              <Stepper label="Tables de jury" value={tables} max={MAX_TABLES} onChange={setTables} />
            </Row>
            <Muted>
              Tu crées ensuite ta grille de notation, tes étapes et les champs des participants, puis tu ajoutes les juges. Tout reste modifiable. Les codes d'accès de l'équipe sont créés
              automatiquement.
            </Muted>
            <Button big title="Créer le concours" loading={busy} onPress={create} disabled={!name.trim()} />
          </Card>
        )}

        {/* Caché : l'état de la synchro est déjà dans l'en-tête, et les réglages ne servent qu'à l'organisateur. */}
        {showSync && (
          <NavCard
            icon="cloud"
            tone={synced ? 'success' : connectionError ? 'danger' : 'warning'}
            title={
              synced
                ? 'Synchronisation active'
                : settings.mode === 'firebase'
                  ? 'Problème de connexion'
                  : 'Mode démo'
            }
            sub={
              synced
                ? 'Touche pour ouvrir les réglages'
                : settings.mode === 'firebase'
                  ? 'Touche pour voir le détail'
                  : 'Les données restent sur cet appareil. Touche pour connecter plusieurs appareils.'
            }
            onPress={() => router.push('/settings')}
          />
        )}
        <Pressable
          onLongPress={() => setShowSync((v) => !v)}
          accessibilityHint="Appui long : afficher ou cacher la synchronisation"
          style={{ padding: space.md }}>
          <Muted style={{ textAlign: 'center' }}>Version {APP_VERSION}</Muted>
        </Pressable>
      </Split>
    </Screen>
  );
}

const ROLE_ICONS: Record<AccessRole, IconName> = {
  organizer: 'settings',
  reception: 'users',
  judge: 'star',
  speaker: 'mic',
  public: 'monitor',
};

function AccessRow({ m }: { m: Membership }) {
  const contest = useContest(m.contestId);
  const { removeMembership } = useBackendCtx();
  const remove = () =>
    Alert.alert('Retirer cet accès de la tablette ?', `Il faudra ressaisir le code pour revenir (${m.label}).`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Retirer', style: 'destructive', onPress: () => removeMembership(m.code) },
    ]);
  const tooOld = !!contest?.minVersion && compareVersions(APP_VERSION, contest.minVersion) < 0;
  return (
    <Row>
      <NavCard
        style={{ flex: 1 }}
        icon={ROLE_ICONS[m.role]}
        title={contest?.name ?? (contest === null ? 'Concours introuvable' : 'Chargement…')}
        sub={m.role === 'judge' ? `Juge · ${m.label}` : ROLE_LABELS[m.role]}
        badge={tooOld ? <Badge label="À mettre à jour" tone="danger" /> : contest?.status === 'live' ? <Badge label={CONTEST_STATUS_LABELS.live} tone="success" /> : undefined}
        onPress={() => router.push(homeRoute(m.contestId, m.role) as never)}
        onLongPress={remove}
      />
      <IconButton icon="close" label={`Retirer l'accès ${ROLE_LABELS[m.role]}`} onPress={remove} />
    </Row>
  );
}
