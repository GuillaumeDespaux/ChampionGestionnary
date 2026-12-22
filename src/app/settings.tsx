import { router } from 'expo-router';
import { useState } from 'react';

import { DeviceNumber } from '@/components/DeviceNumber';
import { Button, Card, Field, H2, Muted, Screen, Segmented, T } from '@/components/ui';
import { useBackendCtx, type AppSettings } from '@/lib/BackendContext';
import { APP_VERSION } from '@/lib/version';
import { C } from '@/theme/tokens';

/** Extrait apiKey/projectId/appId/authDomain d'un bloc `const firebaseConfig = {...}` collé depuis la console. */
function parseSnippet(text: string): Partial<AppSettings['firebase']> {
  const pick = (k: string) => text.match(new RegExp(`${k}["']?\\s*:\\s*["']([^"']+)["']`))?.[1];
  return {
    apiKey: pick('apiKey'),
    projectId: pick('projectId'),
    appId: pick('appId'),
    authDomain: pick('authDomain'),
  };
}

export default function Settings() {
  const { settings, saveSettings, connectionError } = useBackendCtx();
  const [mode, setMode] = useState(settings.mode);
  const [fb, setFb] = useState(settings.firebase);
  const [snippet, setSnippet] = useState('');

  const applySnippet = (text: string) => {
    setSnippet(text);
    const parsed = parseSnippet(text);
    setFb((cur) => ({
      apiKey: parsed.apiKey ?? cur.apiKey,
      projectId: parsed.projectId ?? cur.projectId,
      appId: parsed.appId ?? cur.appId,
      authDomain: parsed.authDomain ?? cur.authDomain,
    }));
  };

  const valid = mode === 'local' || (fb.apiKey && fb.projectId && fb.appId);

  return (
    <Screen
      form
      footer={
        <Button
          big
          icon="check"
          title="Enregistrer"
          disabled={!valid}
          onPress={async () => {
            await saveSettings({ mode, firebase: fb });
            router.back();
          }}
        />
      }>
      <Card>
        <H2>Où sont les données ?</H2>
        <Segmented
          options={[
            { key: 'local', label: 'Démo' },
            { key: 'firebase', label: 'Plusieurs appareils' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <Muted>
          {mode === 'local'
            ? 'Les données restent sur cet appareil. Pratique pour essayer.'
            : 'Tous les appareils qui ont la même configuration Firebase voient les mêmes concours, en direct.'}
        </Muted>
      </Card>

      {mode === 'firebase' && (
        <Card>
          <H2>Configuration Firebase</H2>
          {connectionError && settings.mode === 'firebase' && (
            <T style={{ color: C.danger }}>Erreur de connexion : {connectionError}</T>
          )}
          <Field
            label="Coller le bloc firebaseConfig (facultatif)"
            placeholder="Il remplit les champs ci-dessous."
            value={snippet}
            onChangeText={applySnippet}
            multiline
            style={{ minHeight: 80, textAlignVertical: 'top' }}
          />
          <Field label="apiKey" value={fb.apiKey} onChangeText={(apiKey) => setFb({ ...fb, apiKey })} autoCapitalize="none" />
          <Field label="projectId" value={fb.projectId} onChangeText={(projectId) => setFb({ ...fb, projectId })} autoCapitalize="none" />
          <Field label="appId" value={fb.appId} onChangeText={(appId) => setFb({ ...fb, appId })} autoCapitalize="none" />
        </Card>
      )}

      {settings.mode === 'firebase' && <DeviceNumber />}

      <Muted style={{ textAlign: 'center' }}>Version {APP_VERSION}</Muted>
    </Screen>
  );
}
