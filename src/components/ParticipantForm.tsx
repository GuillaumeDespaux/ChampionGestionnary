import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { cleanNumber, contestFields, fieldValue, hasQuantities, knownItems, mergeList, parseQuantities, quantityKey, missingRequired, participantData, splitName } from '@/lib/fields';
import type { Contest, FieldValue, Participant, ParticipantField, Quantities } from '@/lib/types';
import { C, radius } from '@/theme/tokens';

import { fieldIcon, Icon } from './Icon';
import { QuantityInput } from './QuantityInput';
import { TagInput } from './TagInput';
import { Button, Card, Chip, Field, Grid, H2, IconButton, Label, Muted, Row, T } from './ui';

export type ParticipantInput = ReturnType<typeof participantData> & { bib: number; tableId?: string | null };

/** Ajout ou modification : numéro, nom, prénom, puis les champs choisis par l'organisateur. */
export function ParticipantForm({
  contest,
  participants,
  editing,
  arrived,
  onSubmit,
  onClose,
  children,
}: {
  contest: Contest;
  participants: Participant[];
  editing?: Participant;
  /** Ajout par l'accueil : le participant est déjà là. */
  arrived?: boolean;
  onSubmit: (data: ParticipantInput) => Promise<unknown>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const fields = contestFields(contest);
  const nextBib = participants.reduce((m, p) => Math.max(m, p.bib), 0) + 1;
  const [bib, setBib] = useState<string | null>(editing ? String(editing.bib) : null);
  const [lastName, setLastName] = useState(editing ? splitName(editing).lastName : '');
  const [firstName, setFirstName] = useState(editing ? splitName(editing).firstName : '');
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    editing ? Object.fromEntries(fields.map((f) => [f.id, fieldValue(editing, f)])) : {},
  );
  const [pending, setPending] = useState<Record<string, string>>({});
  const [quantities, setQuantities] = useState<Quantities>(editing?.quantities ?? {});
  const [tableId, setTableId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (id: string, v: FieldValue) => setValues((cur) => ({ ...cur, [id]: v }));
  const title = (f: ParticipantField) => (f.required ? `${f.name} *` : f.name);
  const text = (id: string) => {
    const v = values[id];
    return typeof v === 'string' ? v : '';
  };
  const list = (id: string) => {
    const v = values[id];
    return Array.isArray(v) ? v : [];
  };

  const bibText = bib ?? String(nextBib);
  const bibNumber = /^\d+$/.test(bibText.trim()) ? Number(bibText) : 0;
  // Averti sans bloquer : hors ligne, deux tablettes peuvent donner le même numéro, corrigé ensuite.
  const sameBib = participants.filter((p) => p.bib === bibNumber && p.id !== editing?.id);
  const badNumber = fields.find((f) => f.kind === 'number' && text(f.id).trim() && !cleanNumber(text(f.id)));
  // Le texte d'une liste pas encore validé avec + compte aussi.
  const missing = missingRequired(fields, values).filter((f) => !pending[f.id]?.trim());
  const singleTable = contest.tables.length === 1 ? contest.tables[0].id : null;
  // Sans table, aucun juge ne verrait ce retardataire : la moins chargée est proposée.
  const load = (tid: string) => participants.filter((p) => p.tableId === tid && p.status !== 'withdrawn').length;
  const table = tableId ?? (arrived ? [...contest.tables].sort((a, b) => load(a.id) - load(b.id))[0]?.id : null) ?? null;

  const submit = async () => {
    setSaving(true);
    try {
      // On garde les valeurs des champs retirés depuis, pour ne rien perdre.
      const out: Record<string, FieldValue> = { ...editing?.fields };
      const amounts: Quantities = { ...editing?.quantities };
      for (const f of fields) {
        if (hasQuantities(f)) {
          const rest = parseQuantities(pending[f.id] ?? '', f.unit!);
          const names = rest.names.reduce((all, n) => (all.some((x) => quantityKey(x) === quantityKey(n)) ? all : [...all, n]), list(f.id));
          const all = { ...quantities[f.id], ...rest.quantities };
          out[f.id] = names;
          // Seulement les éléments encore dans la liste, avec une quantité remplie.
          amounts[f.id] = Object.fromEntries(names.map(quantityKey).flatMap((k) => (all[k]?.trim() ? [[k, all[k].trim()]] : [])));
        } else if (f.kind === 'list') out[f.id] = mergeList(list(f.id), pending[f.id] ?? '');
        else out[f.id] = f.kind === 'number' ? cleanNumber(text(f.id)) : text(f.id).trim();
      }
      const data = { ...participantData(lastName, firstName, out, amounts), bib: bibNumber };
      // Une correction ne touche ni à la table ni au statut.
      await onSubmit(editing ? data : { ...data, tableId: table ?? singleTable });
      if (!editing) {
        setBib(null);
        setLastName('');
        setFirstName('');
        setValues({});
        setQuantities({});
        setPending({});
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{editing ? 'Modifier le participant' : 'Nouveau participant'}</H2>
        <IconButton icon="close" label="Fermer le formulaire" onPress={onClose} />
      </Row>
      {arrived && <Muted>Il sera marqué « Arrivé » tout de suite.</Muted>}
      <Grid min={260} max={3}>
        <Field label="Numéro" value={bibText} onChangeText={setBib} keyboardType="number-pad" selectTextOnFocus />
        <Field label="Nom *" value={lastName} onChangeText={setLastName} autoCapitalize="words" autoCorrect={false} />
        <Field label="Prénom" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoCorrect={false} />
        {fields.map((f) => {
          if (hasQuantities(f))
            return (
              <QuantityInput
                key={f.id}
                label={title(f)}
                unit={f.unit!}
                items={list(f.id)}
                quantities={quantities[f.id] ?? {}}
                pending={pending[f.id] ?? ''}
                known={knownItems(participants, f)}
                onChange={(items, amounts, rest) => {
                  set(f.id, items);
                  setQuantities((cur) => ({ ...cur, [f.id]: amounts }));
                  setPending((cur) => ({ ...cur, [f.id]: rest }));
                }}
              />
            );
          if (f.kind === 'list')
            return (
              <TagInput
                key={f.id}
                label={title(f)}
                placeholder="Une valeur, puis +"
                items={list(f.id)}
                pending={pending[f.id] ?? ''}
                onChange={(items, rest) => {
                  set(f.id, items);
                  setPending((cur) => ({ ...cur, [f.id]: rest }));
                }}
              />
            );
          if (f.kind === 'icon') {
            const on = text(f.id) === 'Oui';
            return (
              <Pressable
                key={f.id}
                accessibilityRole="switch"
                accessibilityLabel={f.name}
                accessibilityState={{ checked: on }}
                onPress={() => set(f.id, on ? '' : 'Oui')}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 52,
                  paddingHorizontal: 14,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: on ? C.highlight : C.border,
                  backgroundColor: on ? C.highlight : C.card,
                }}>
                <Icon name={fieldIcon(f.icon)} size={24} color={on ? C.onHighlight : C.muted} />
                <T style={{ flex: 1, fontWeight: '700', color: on ? C.onHighlight : C.muted }}>{f.name}</T>
                <T style={{ color: on ? C.onHighlight : C.muted }}>{on ? 'Oui' : 'Non'}</T>
              </Pressable>
            );
          }
          if (f.kind === 'choice' || f.kind === 'bool') {
            const current = text(f.id);
            const base = f.kind === 'bool' ? ['Oui', 'Non'] : (f.options ?? []);
            // Une valeur importée ou retirée des choix reste visible.
            const options = current && !base.includes(current) ? [...base, current] : base;
            return (
              <View key={f.id} style={{ gap: 8 }}>
                <Label>{title(f)}</Label>
                <Row wrap>
                  {options.map((o) => (
                    <Chip key={o} label={o} active={current === o} onPress={() => set(f.id, current === o ? '' : o)} />
                  ))}
                </Row>
              </View>
            );
          }
          return (
            <Field
              key={f.id}
              label={title(f)}
              value={text(f.id)}
              onChangeText={(v) => set(f.id, v)}
              keyboardType={f.kind === 'number' ? 'decimal-pad' : 'default'}
            />
          );
        })}
      </Grid>
      {sameBib.length > 0 && (
        <T style={{ color: C.danger }}>
          Le numéro {bibNumber} est déjà pris par {sameBib.map((p) => p.name).join(', ')}.
        </T>
      )}
      {bibNumber === 0 && <T style={{ color: C.danger }}>Le numéro doit être un nombre supérieur à 0.</T>}
      {badNumber && <T style={{ color: C.danger }}>« {badNumber.name} » doit être un nombre.</T>}

      {!editing && !singleTable && (
        <View style={{ gap: 8 }}>
          <Label>Table de jury</Label>
          <Row wrap>
            {contest.tables.map((t) => (
              <Chip key={t.id} label={t.name} active={table === t.id} onPress={() => setTableId(t.id)} />
            ))}
          </Row>
        </View>
      )}
      <Button
        big
        title={(editing ? 'Enregistrer' : 'Ajouter') + (sameBib.length > 0 ? ' quand même' : '')}
        loading={saving}
        onPress={submit}
        disabled={!lastName.trim() || bibNumber === 0 || !!badNumber || missing.length > 0}
      />
      {(!lastName.trim() || missing.length > 0) && (
        <Muted>À remplir : {[!lastName.trim() && 'Nom', ...missing.map((f) => f.name)].filter(Boolean).join(', ')}.</Muted>
      )}
      {children}
    </Card>
  );
}
