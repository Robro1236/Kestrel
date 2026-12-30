import { StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { nextUp } from '../kit/next';
import type { KitItem } from '../kit/rules';
import { colors, fonts, ui } from '../theme';

// A whole kit is a lot to face at once, so this names one free step and one thing to buy. Display only: the
// checklist below stays the one place to check things off, so nothing changes under a finger.
export function NextUp({ kit, checked }: { kit: KitItem[]; checked: string[] }) {
  const { home, buy } = nextUp(kit, checked);
  if (!home && !buy) return null;
  const row = (when: string, i?: KitItem) =>
    i ? (
      <View style={styles.row}>
        <Text style={styles.when}>{when}</Text>
        <Text style={styles.item}>
          {i.label}
          {i.qty ? <Text style={styles.qty}>  {i.qty}</Text> : null}
        </Text>
      </View>
    ) : null;
  return (
    <View style={ui.card}>
      <Text accessibilityRole="header" style={ui.cardTitle}>{t('Do this next')}</Text>
      {row(t('Free, maybe already at home'), home)}
      {row(t('On your next shopping trip'), buy)}
      <Text style={styles.note}>
        {t('One or two things a week is enough. Check them off below.')} <Text style={styles.source}>{t('Source: {name}', { name: 'Ready.gov' })}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2 },
  when: { fontFamily: fonts.semi, fontSize: 13, color: colors.subtle },
  item: { fontFamily: fonts.semi, fontSize: 16, color: colors.ink },
  qty: { fontFamily: fonts.bold, color: colors.primary, fontVariant: ['tabular-nums'] },
  note: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  source: { fontFamily: fonts.body, fontSize: 12, color: colors.subtle },
});
