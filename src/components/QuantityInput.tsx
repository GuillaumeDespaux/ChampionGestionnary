import { View } from 'react-native';

import { norm, parseQuantities, quantityKey } from '@/lib/fields';
import { C } from '@/theme/tokens';

import { Chip, Field, IconButton, Muted, Row, T } from './ui';

const SUGGESTIONS = 6;

/** Saisie d'une liste avec quantités. Le texte pas encore ajouté (`pending`) est tenu par le parent, comme dans TagInput. */
export function QuantityInput({
  label,
  unit,
  items,
  quantities,
  pending,
  known,
  onChange,
}: {
  label: string;
  unit: string;
  items: string[];
  /** quantityKey(nom) → quantité. */
  quantities: Record<string, string>;
  pending: string;
  /** Noms déjà saisis dans le concours, proposés pendant la frappe. */
  known: string[];
  onChange: (items: string[], quantities: Record<string, string>, pending: string) => void;
}) {
  const add = (text: string) => {
    const more = parseQuantities(text, unit);
    const has = (n: string) => items.some((x) => quantityKey(x) === quantityKey(n));
    onChange([...items, ...more.names.filter((n) => !has(n))], { ...quantities, ...more.quantities }, '');
  };
  const typed = norm(pending);
  const suggestions = known.filter((k) => norm(k).includes(typed) && !items.some((x) => norm(x) === norm(k))).slice(0, SUGGESTIONS);

  return (
    <View style={{ gap: 10 }}>
      <Row style={{ alignItems: 'flex-end' }}>
        <Field
          containerStyle={{ flex: 1 }}
          label={label}
          placeholder="Un nom, puis +"
          value={pending}
          onChangeText={(t) => onChange(items, quantities, t)}
          onSubmitEditing={() => add(pending)}
          submitBehavior="submit"
          returnKeyType="done"
        />
        <IconButton icon="plus" tone="primary" label={`Ajouter à ${label}`} onPress={() => add(pending)} />
      </Row>
      {suggestions.length > 0 && (
        <Row wrap style={{ gap: 8 }}>
          {suggestions.map((k) => (
            <Chip key={k} label={k} active={false} onPress={() => add(k)} />
          ))}
        </Row>
      )}
      {items.map((name) => {
        const key = quantityKey(name);
        const value = quantities[key] ?? '';
        return (
          <Row key={key} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 10 }}>
            <T style={{ flex: 1, fontWeight: '600' }}>{name}</T>
            <Field
              containerStyle={{ width: 110 }}
              label={`Quantité (${unit})`}
              accessibilityLabel={`Quantité de ${name}, en ${unit}`}
              value={value}
              onChangeText={(q) => onChange(items, { ...quantities, [key]: q }, pending)}
            />
            <IconButton
              icon="close"
              label={`Retirer ${name}`}
              onPress={() => {
                const { [key]: _removed, ...rest } = quantities;
                onChange(items.filter((x) => x !== name), rest, pending);
              }}
            />
          </Row>
        );
      })}
      {items.some((n) => !quantities[quantityKey(n)]?.trim()) && <Muted>Une quantité peut rester vide.</Muted>}
    </View>
  );
}
