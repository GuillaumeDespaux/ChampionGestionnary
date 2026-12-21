import { useState } from 'react';

import { useBackend } from '@/lib/BackendContext';
import { useDeviceName } from '@/lib/device';

import { Button, Card, Field, H2, Muted } from './ui';

/** Numéro de la tablette, affiché à l'organisateur dans « Appareils ». `onlyIfEmpty` : disparaît une fois rempli. */
export function DeviceNumber({ onlyIfEmpty = false }: { onlyIfEmpty?: boolean }) {
  const backend = useBackend();
  const [name, save] = useDeviceName();
  const [draft, setDraft] = useState<string>();
  if (name === undefined || (onlyIfEmpty && name)) return null;
  const value = draft ?? name;
  return (
    <Card>
      <H2>Numéro de cette tablette</H2>
      <Muted>Colle une étiquette avec le même numéro. L'organisateur voit ainsi qui utilise quelle tablette.</Muted>
      <Field label="Numéro ou nom" value={value} onChangeText={setDraft} placeholder="1" maxLength={20} />
      <Button
        title={draft !== undefined && draft.trim() === name ? 'Enregistré' : 'Enregistrer le numéro'}
        variant="secondary"
        disabled={!value.trim() || value.trim() === name}
        onPress={async () => {
          await save(value);
          setDraft(value.trim());
          backend.deviceRenamed();
        }}
      />
    </Card>
  );
}
