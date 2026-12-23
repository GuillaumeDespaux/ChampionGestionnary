import { StyleSheet, Text, View } from 'react-native';

import type { ParticipantField } from '@/lib/types';
import { C, D, radius, space } from '@/theme/tokens';

import { fieldIcon, Icon } from './Icon';

/** Icônes d'un participant, en évidence. Rien ne s'affiche quand il n'y en a aucune. `labels` : avec le nom du champ. */
export function FieldIcons({ fields, size = 20, labels, dark }: { fields: ParticipantField[]; size?: number; labels?: boolean; dark?: boolean }) {
  if (!fields.length) return null;
  const fg = dark ? D.onAccent : C.onHighlight;
  return (
    <View style={st.row}>
      {fields.map((f) => (
        <View
          key={f.id}
          accessible
          accessibilityLabel={f.name}
          style={[st.pill, { backgroundColor: dark ? D.accent : C.highlight, padding: size * 0.35, paddingHorizontal: labels ? size * 0.7 : size * 0.35 }]}>
          <Icon name={fieldIcon(f.icon)} size={size} color={fg} />
          {labels && <Text style={{ color: fg, fontWeight: '800', fontSize: size * 0.85 }}>{f.name}</Text>}
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.full },
});
