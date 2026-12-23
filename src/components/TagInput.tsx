import { Pressable, View } from 'react-native';

import { mergeList } from '@/lib/fields';
import { C, radius } from '@/theme/tokens';

import { Icon } from './Icon';
import { Field, IconButton, Row, T } from './ui';

/** Saisie d'une liste. Le texte pas encore ajouté (`pending`) est tenu par le parent, pour ne pas le perdre à l'envoi. */
export function TagInput({
  label,
  placeholder,
  items,
  pending,
  onChange,
}: {
  label: string;
  placeholder?: string;
  items: string[];
  pending: string;
  onChange: (items: string[], pending: string) => void;
}) {
  const commit = () => onChange(mergeList(items, pending), '');
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ alignItems: 'flex-end' }}>
        <Field
          containerStyle={{ flex: 1 }}
          label={label}
          placeholder={placeholder}
          value={pending}
          onChangeText={(t) => onChange(items, t)}
          onSubmitEditing={commit}
          submitBehavior="submit"
          returnKeyType="done"
        />
        <IconButton icon="plus" tone="primary" label={`Ajouter à ${label}`} onPress={commit} />
      </Row>
      {items.length > 0 && (
        <Row wrap style={{ gap: 8 }}>
          {items.map((x) => (
            <Pressable
              key={x}
              accessibilityRole="button"
              accessibilityLabel={`Retirer ${x}`}
              onPress={() => onChange(items.filter((i) => i !== x), pending)}
              style={{
                minHeight: 44,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 14,
                borderRadius: radius.full,
                backgroundColor: C.primarySoft,
              }}>
              <T style={{ color: C.primary, fontWeight: '600', flexShrink: 1 }}>{x}</T>
              <Icon name="close" size={16} color={C.primary} />
            </Pressable>
          ))}
        </Row>
      )}
    </View>
  );
}
