import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { FIELD_KIND_HELP, FIELD_KIND_LABELS, fieldNameError, makeField, mergeList, NO_FLAGS, type FieldFlags } from '@/lib/fields';
import type { FieldKind, ParticipantField } from '@/lib/types';
import { C, radius } from '@/theme/tokens';

import { FieldIcons } from './FieldIcons';
import { FIELD_ICONS, fieldIcon, Icon } from './Icon';
import { TagInput } from './TagInput';
import { Button, Card, Chip, Field, H2, IconButton, Muted, Row, T } from './ui';

interface Draft extends FieldFlags {
  /** Absent pour un nouveau champ. */
  id?: string;
  name: string;
  kind: FieldKind;
  options: string[];
  pending: string;
  icon: string;
}

const EMPTY: Draft = { name: '', kind: 'text', options: [], pending: '', icon: 'mic', ...NO_FLAGS };
const FLAGS: { key: keyof FieldFlags; label: string }[] = [
  { key: 'required', label: 'Obligatoire' },
  { key: 'showToSpeaker', label: 'Visible par le speaker' },
  { key: 'showToJudge', label: 'Visible par le juge' },
];
/** Un champ Oui / Non peut devenir une icône et inversement : les réponses sont gardées. */
const SWAPPABLE: FieldKind[] = ['bool', 'icon'];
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
    required: draft.required && draft.kind !== 'icon',
    showToSpeaker: draft.showToSpeaker,
    showToJudge: draft.showToJudge,
  };

  const kinds = !draft.id ? KINDS : SWAPPABLE.includes(draft.kind) ? SWAPPABLE : [];
  // Une icône sert surtout au speaker : visible par lui, sauf si l'organisateur décoche.
  const pickKind = (kind: FieldKind) =>
    setDraft({ ...draft, kind, showToSpeaker: draft.showToSpeaker || (kind === 'icon' && draft.kind !== 'icon') });

  const move = (i: number, by: number) => {
    const next = [...fields];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return onChange(next);
  };

  const save = async () => {
    const next = draft.id
      ? fields.map((f) =>
          f.id === draft.id
            ? {
                ...f,
                name: draft.name.trim(),
                kind: draft.kind,
                ...flags,
                ...(draft.kind === 'choice' ? { options } : {}),
                ...(draft.kind === 'icon' ? { icon: draft.icon } : {}),
              }
            : f,
        )
      : [...fields, makeField(draft.name, draft.kind, options, flags, draft.icon)];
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
          <Row>
            {f.kind === 'icon' && <FieldIcons fields={[f]} />}
            <T style={{ fontWeight: '700', flexShrink: 1 }}>{f.name}</T>
          </Row>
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
                  icon: fieldIcon(f.icon),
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
        {kinds.length > 0 && (
          <>
            <T style={{ fontWeight: '600', fontSize: 15 }}>Type</T>
            <Row wrap>
              {kinds.map((k) => (
                <Chip key={k} label={FIELD_KIND_LABELS[k]} active={draft.kind === k} onPress={() => pickKind(k)} />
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
        {draft.kind === 'icon' && (
          <>
            <T style={{ fontWeight: '600', fontSize: 15 }}>Icône</T>
            <Row wrap>
              {FIELD_ICONS.map(({ name, label }) => {
                const active = draft.icon === name;
                return (
                  <Pressable
                    key={name}
                    accessibilityRole="button"
                    accessibilityLabel={`Icône ${label}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => setDraft({ ...draft, icon: name })}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderColor: active ? C.highlight : C.border,
                      backgroundColor: active ? C.highlight : C.card,
                    }}>
                    <Icon name={name} size={26} color={active ? C.onHighlight : C.muted} />
                  </Pressable>
                );
              })}
            </Row>
          </>
        )}
        <T style={{ fontWeight: '600', fontSize: 15 }}>Options</T>
        <Row wrap>
          {FLAGS.filter(({ key }) => key !== 'required' || draft.kind !== 'icon').map(({ key, label }) => (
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
