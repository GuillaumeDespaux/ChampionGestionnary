import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { FIELD_KIND_HELP, FIELD_KIND_LABELS, fieldNameError, makeField, hasQuantities, mergeList, NO_FLAGS, UNITS, type FieldFlags } from '@/lib/fields';
import type { FieldKind, ParticipantField } from '@/lib/types';
import { C, radius } from '@/theme/tokens';

import { FieldIcons } from './FieldIcons';
import { FIELD_ICONS, fieldIcon, Icon } from './Icon';
import { TagInput } from './TagInput';
import { Button, Card, Chip, Field, H2, IconButton, Muted, Row, Segmented, T } from './ui';

interface Draft extends FieldFlags {
  /** Absent pour un nouveau champ. */
  id?: string;
  name: string;
  kind: DraftKind;
  options: string[];
  pending: string;
  icon: string;
}

/** « Liste avec quantités » est enregistrée comme une liste qui a une unité. */
type DraftKind = FieldKind | 'quantities';
const LABELS: Record<DraftKind, string> = { ...FIELD_KIND_LABELS, quantities: 'Liste avec quantités' };
const HELP: Record<DraftKind, string> = {
  ...FIELD_KIND_HELP,
  quantities: 'Plusieurs éléments, chacun avec sa quantité. Ex. Ingrédients : tomate 120 g, mozzarella 80 g.',
};
const stored = (k: DraftKind): FieldKind => (k === 'quantities' ? 'list' : k);

const EMPTY: Draft = { name: '', kind: 'text', options: [], pending: '', icon: 'mic', ...NO_FLAGS };
const QUANTITY_KEY = { showToSpeaker: 'quantityToSpeaker', showToJudge: 'quantityToJudge' } as const;
const withoutUnit = ({ unit: _u, quantityToSpeaker: _s, quantityToJudge: _j, ...f }: ParticipantField): ParticipantField => f;
const FLAGS: { key: 'required' | 'showToSpeaker' | 'showToJudge'; label: string }[] = [
  { key: 'required', label: 'Obligatoire' },
  { key: 'showToSpeaker', label: 'Visible par le speaker' },
  { key: 'showToJudge', label: 'Visible par le juge' },
];
/** Types interchangeables après coup, sans perdre les réponses. */
const SWAPPABLE: DraftKind[][] = [['bool', 'icon'], ['list', 'quantities']];
const KINDS: DraftKind[] = ['text', 'number', 'list', 'quantities', 'choice', 'bool', 'icon'];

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
    ...(draft.kind === 'quantities' && {
      unit: draft.unit?.trim() || 'g',
      quantityToSpeaker: draft.showToSpeaker && !!draft.quantityToSpeaker,
      quantityToJudge: draft.showToJudge && !!draft.quantityToJudge,
    }),
  };

  const kinds = !draft.id ? KINDS : (SWAPPABLE.find((s) => s.includes(draft.kind)) ?? []);
  // Une icône sert surtout au speaker : visible par lui, sauf si l'organisateur décoche.
  // Une liste avec quantités : le juge voit tout, le speaker seulement les noms, sauf choix contraire.
  const pickKind = (kind: DraftKind) => {
    if (kind === draft.kind) return;
    const quantities = kind === 'quantities';
    setDraft({
      ...draft,
      kind,
      showToSpeaker: draft.showToSpeaker || kind === 'icon' || (quantities && !draft.id),
      ...(quantities && { unit: draft.unit || 'g', showToJudge: true, quantityToJudge: true, quantityToSpeaker: false }),
    });
  };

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
                ...withoutUnit(f),
                name: draft.name.trim(),
                kind: stored(draft.kind),
                ...flags,
                ...(draft.kind === 'choice' ? { options } : {}),
                ...(draft.kind === 'icon' ? { icon: draft.icon } : {}),
              }
            : f,
        )
      : [...fields, makeField(draft.name, stored(draft.kind), options, flags, draft.icon)];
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
              LABELS[hasQuantities(f) ? 'quantities' : f.kind] + (f.options?.length ? ` : ${f.options.join(', ')}` : '') + (hasQuantities(f) ? ` (${f.unit})` : ''),
              ...FLAGS.filter(({ key }) => f[key]).map(
                ({ key, label }) => label + (hasQuantities(f) && key !== 'required' ? (f[QUANTITY_KEY[key]] ? ', avec les quantités' : ', sans les quantités') : ''),
              ),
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
                  kind: hasQuantities(f) ? 'quantities' : f.kind,
                  unit: f.unit,
                  quantityToSpeaker: !!f.quantityToSpeaker,
                  quantityToJudge: !!f.quantityToJudge,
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
                <Chip key={k} label={LABELS[k]} active={draft.kind === k} onPress={() => pickKind(k)} />
              ))}
            </Row>
            <Muted>{HELP[draft.kind]}</Muted>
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
        {draft.kind === 'quantities' && (
          <>
            <T style={{ fontWeight: '600', fontSize: 15 }}>Unité</T>
            <Row wrap>
              {UNITS.map((u) => (
                <Chip key={u} label={u} active={draft.unit === u} onPress={() => setDraft({ ...draft, unit: u })} />
              ))}
            </Row>
            <Muted>Pour un seul élément dans une autre unité, écris-la avec la quantité : « 2 kg ».</Muted>
            {(['showToJudge', 'showToSpeaker'] as const).map((key) => (
              <View key={key} style={{ gap: 6 }}>
                <T style={{ fontWeight: '600', fontSize: 15 }}>{key === 'showToJudge' ? 'Le juge voit' : 'Le speaker voit'}</T>
                <Segmented
                  options={[
                    { key: 'none', label: 'Rien' },
                    { key: 'names', label: 'Noms' },
                    { key: 'all', label: 'Noms et quantités' },
                  ]}
                  value={!draft[key] ? 'none' : draft[QUANTITY_KEY[key]] ? 'all' : 'names'}
                  onChange={(v) => setDraft({ ...draft, [key]: v !== 'none', [QUANTITY_KEY[key]]: v === 'all' })}
                />
              </View>
            ))}
            <Muted>{"L'organisateur et l'accueil voient toujours les quantités : ce sont eux qui les saisissent. L'affichage public n'en montre aucune."}</Muted>
          </>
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
          {FLAGS.filter(({ key }) => (key === 'required' ? draft.kind !== 'icon' : draft.kind !== 'quantities')).map(({ key, label }) => (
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
