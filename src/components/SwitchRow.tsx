import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { colors, fonts } from '../theme';

// A checkbox row that turns something on or off.
export function SwitchRow({ on, onPress, children }: { on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Tap accessibilityRole="switch" aria-checked={on} onPress={onPress} style={styles.row}>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={16} color="#fff" weight={3} /> : null}</View>
      <Text style={styles.text}>{children}</Text>
    </Tap>
  );
}

// Box matches the kit checklist's Check in app/plan.tsx.
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  text: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.text },
});
