import { useState } from 'react';
import { Alert, View } from 'react-native';

import { FIELD_KIND_HELP, FIELD_KIND_LABELS, fieldNameError, makeField, mergeList, NO_FLAGS, type FieldFlags } from '@/lib/fields';
import type { FieldKind, ParticipantField } from '@/lib/types';
import { C } from '@/theme/tokens';

import { TagInput } from './TagInput';
import { Button, Card, Chip, Field, H2, IconButton, Muted, Row, T } from './ui';

interface Draft extends FieldFlags {
  /** Absent pour un nouveau champ. */
  id?: string;
  name: string;
  kind: FieldKind;
  options: string[];
  pending: string;
}

const EMPTY: Draft = { name: '', kind: 'text', options: [], pending: '', ...NO_FLAGS };
const FLAGS: { key: keyof FieldFlags; label: string }[] = [
  { key: 'required', label: 'Obligatoire' },
  { key: 'showToSpeaker', label: 'Visible par le speaker' },
  { key: 'showToJudge', label: 'Visible par le juge' },
];
const KINDS = Object.keys(FIELD_KIND_LABELS) as FieldKind[];

/** L'organisateur choisit les informations demandées pour chaque participant. Chaque changement est enregistré tout de suite. */
export function FieldsEditor({
  fields,
  onChange,
  onClose,
}: {
  fields: ParticipantField[];
  onChange: (fields: ParticipantField[]) => Promise<unknown>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const error = fieldNameError(draft.name, fields.filter((f) => f.id !== draft.id));
  const options = mergeList(draft.options, draft.pending);
  const ready = !!draft.name.trim() && !error && (draft.kind !== 'choice' || options.length >= 2);

  const flags: FieldFlags = {
    required: draft.required,
    showToSpeaker: draft.showToSpeaker,
    showToJudge: draft.showToJudge,
  };

  const move = (i: number, by: number) => {
    const next = [...fields];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return onChange(next);
  };

  const save = async () => {
    const next = draft.id
      ? fields.map((f) =>
          f.id === draft.id ? { ...f, name: draft.name.trim(), ...flags, ...(f.kind === 'choice' ? { options } : {}) } : f,
        )
      : [...fields, makeField(draft.name, draft.kind, options, flags)];
    await onChange(next);
    setDraft(EMPTY);
  };

  const remove = (f: ParticipantField) =>
    Alert.alert(`Retirer « ${f.name} » ?`, "Ce champ ne sera plus demandé ni affiché pour aucun participant.", [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: async () => {
          await onChange(fields.filter((x) => x.id !== f.id));
          if (draft.id === f.id) setDraft(EMPTY);
        },
      },
    ]);

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Champs des participants</H2>
        <IconButton icon="close" label="Fermer les champs" onPress={onClose} />
      </Row>
      <Muted>Numéro, nom et prénom sont toujours demandés. Ajoute ici les autres informations.</Muted>

      {fields.map((f, i) => (
        <View key={f.id} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 12, gap: 8 }}>
          <T style={{ fontWeight: '700' }}>{f.name}</T>
          <Muted>
            {[
              FIELD_KIND_LABELS[f.kind] + (f.options?.length ? ` : ${f.options.join(', ')}` : ''),
              ...FLAGS.filter(({ key }) => f[key]).map(({ label }) => label),
            ].join(' · ')}
          </Muted>
          <Row>
            <IconButton
              icon="edit"
              label={`Modifier le champ ${f.name}`}
              onPress={() =>
                setDraft({
                  id: f.id,
                  name: f.name,
                  kind: f.kind,
                  options: f.options ?? [],
                  pending: '',
                  required: !!f.required,
                  showToSpeaker: !!f.showToSpeaker,
                  showToJudge: !!f.showToJudge,
                })
              }
            />
            {i > 0 && <IconButton icon="up" label={`Monter ${f.name}`} onPress={() => move(i, -1)} />}
            {i < fields.length - 1 && <IconButton icon="down" label={`Descendre ${f.name}`} onPress={() => move(i, 1)} />}
            <View style={{ flex: 1 }} />
            <IconButton icon="trash" tone="danger" label={`Retirer le champ ${f.name}`} onPress={() => remove(f)} />
          </Row>
        </View>
      ))}

      <View style={{ gap: 12, borderTopWidth: 1, borderColor: C.border, paddingTop: 16 }}>
        <T style={{ fontWeight: '700' }}>{draft.id ? 'Modifier le champ' : 'Nouveau champ'}</T>
        <Field
          label="Nom du champ"
          placeholder="Ville, Ingrédients, Âge…"
          value={draft.name}
          onChangeText={(name) => setDraft({ ...draft, name })}
        />
        {error && <T style={{ color: C.danger }}>{error}</T>}
        {!draft.id && (
          <>
            <T style={{ fontWeight: '600', fontSize: 15 }}>Type</T>
            <Row wrap>
              {KINDS.map((k) => (
                <Chip key={k} label={FIELD_KIND_LABELS[k]} active={draft.kind === k} onPress={() => setDraft({ ...draft, kind: k })} />
              ))}
            </Row>
            <Muted>{FIELD_KIND_HELP[draft.kind]}</Muted>
          </>
        )}
        {draft.kind === 'choice' && (
          <TagInput
            label="Choix proposés (2 au minimum)"
            placeholder="Un choix, puis +"
            items={draft.options}
            pending={draft.pending}
            onChange={(o, pending) => setDraft({ ...draft, options: o, pending })}
          />
        )}
        <T style={{ fontWeight: '600', fontSize: 15 }}>Options</T>
        <Row wrap>
          {FLAGS.map(({ key, label }) => (
            <Chip
              key={key}
              label={draft[key] ? `✓ ${label}` : label}
              active={draft[key]}
              onPress={() => setDraft({ ...draft, [key]: !draft[key] })}
            />
          ))}
        </Row>
        <Row>
          <Button
            style={{ flex: 1 }}
            icon={draft.id ? 'check' : 'plus'}
            title={draft.id ? 'Enregistrer le champ' : 'Ajouter ce champ'}
            disabled={!ready}
            onPress={save}
          />
          {draft.id && <Button title="Annuler" variant="ghost" onPress={() => setDraft(EMPTY)} />}
        </Row>
      </View>
    </Card>
  );
}
