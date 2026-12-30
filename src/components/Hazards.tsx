import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from './Icon';
import { Step } from './Steps';
import { getLang, known, t } from '../i18n';
import { colors, fonts, ui } from '../theme';

import { STEPS_CHECKED_ES } from '../kit/emergencies';
import { HAZARD_ADVICE } from '../kit/hazardAdvice';
import { localDay } from '../date';
import { isAtLeastModerate, type Hazard } from '../kit/rules';

const LABELS: Record<string, string> = {
  earthquake: 'Earthquake',
  inland_flood: 'Inland flooding',
  coastal_flood: 'Coastal flooding',
  heat_wave: 'Heat wave',
  wildfire: 'Wildfire',
  hurricane: 'Hurricane',
  tornado: 'Tornado',
  winter_weather: 'Winter weather',
  cold_wave: 'Cold wave',
  ice_storm: 'Ice storm',
  drought: 'Drought',
};
const nameOf = (type: string) => (LABELS[type] ? t(LABELS[type]) : type);
const RANK = ['Very High', 'Relatively High', 'Relatively Moderate'];

type Props = {
  // From lookup?kind=area; null while loading or when it failed with nothing saved.
  hazards: Hazard[] | null;
  inUs: boolean;
  county?: string;
  fetchedAt?: string;
  failed: boolean;
};

export function Hazards({ hazards, inUs, county, fetchedAt, failed }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = (hazards ?? [])
    .filter((h) => isAtLeastModerate(h.rating))
    .sort((a, b) => RANK.indexOf(a.rating) - RANK.indexOf(b.rating));
  let body;
  if (!hazards) body = <Text style={styles.note}>{failed ? t("Couldn't load your area's hazards right now.") : t("Checking your area's hazards…")}</Text>;
  else if (!inUs) body = <Text style={styles.note}>{t('Hazard data is only available in the US for now.')}</Text>;
  else if (!shown.length) body = <Text style={styles.note}>{county ? t('No hazards rated Relatively Moderate or higher for {county}.', { county }) : t('No hazards rated Relatively Moderate or higher.')}</Text>;
  else
    body = [
      <Text key="top" style={styles.top}>
        {t(county ? "{county}'s top risk: {hazard}, rated {rating}. Tap a hazard for what to do." : "Your area's top risk: {hazard}, rated {rating}. Tap a hazard for what to do.", { county: county ?? '', hazard: nameOf(shown[0].type), rating: known(shown[0].rating) })}
      </Text>,
      ...shown.map((h) => {
      const label = nameOf(h.type);
      const advice = HAZARD_ADVICE[h.type];
      const expanded = open === h.type;
      const row = (
        <>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.end}>
            <Text style={styles.rating}>{known(h.rating)}</Text>
            {advice ? <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={16} color={colors.muted} /> : null}
          </View>
        </>
      );
      return (
        <View key={h.type} style={styles.item}>
          {advice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('{hazard}, {rating}. What to do', { hazard: label, rating: known(h.rating) })}
              aria-expanded={expanded}
              onPress={() => setOpen(expanded ? null : h.type)}
              style={styles.row}
            >
              {row}
            </Pressable>
          ) : (
            <View style={styles.row}>{row}</View>
          )}
          {advice && expanded ? (
            <View style={styles.advice}>
              {advice.steps.map((s) => (
                <Step key={s}>
                  <Text style={styles.step}>{t(s)}</Text>
                </Step>
              ))}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t('Read more about {hazard} on Ready.gov', { hazard: label.toLowerCase() })}
                onPress={() => Linking.openURL(t(advice.url))}
                style={styles.link}
              >
                <Text style={styles.linkText}>{t('Read more on Ready.gov')}</Text>
              </Pressable>
              <Text style={styles.source}>{getLang() === 'es' ? t('Source: Ready.gov, {page}, checked {date}.', { page: t(advice.page), date: STEPS_CHECKED_ES }) : `Source: Ready.gov, "${advice.page}" (updated ${advice.updated})`}</Text>
            </View>
          ) : null}
        </View>
      );
    }),
    ];
  return (
    <View style={styles.section}>
      {body}
      {hazards && inUs ? (
        <Text style={styles.source}>
          {t('Source: FEMA National Risk Index (county level)')}{county ? `, ${county}` : ''}
          {fetchedAt ? `, ${t(failed ? 'saved {date}' : 'fetched {date}', { date: localDay(fetchedAt) })}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: ui.card,
  item: { borderBottomWidth: 1, borderBottomColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  label: { fontFamily: fonts.semi, fontSize: 16 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rating: { fontFamily: fonts.body, fontSize: 15, color: colors.muted },
  advice: { backgroundColor: colors.bg, borderRadius: 8, padding: 12, gap: 6, marginBottom: 8 },
  step: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: fonts.semi, color: colors.primary, fontSize: 15 },
  top: { fontFamily: fonts.semi, fontSize: 16, color: colors.ink, marginBottom: 4 },
  note: { fontFamily: fonts.body, fontSize: 15, color: colors.muted },
  source: { fontFamily: fonts.body, fontSize: 12, color: colors.subtle },
});
