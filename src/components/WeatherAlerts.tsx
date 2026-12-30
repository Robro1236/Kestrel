import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SwitchRow } from './SwitchRow';
import { known, t } from '../i18n';
import { type AlertPlace, alertSupport, syncAlerts, turnOffAlerts, turnOnAlerts } from '../push';
import { colors, fonts, ui } from '../theme';

// Opt-in for severe weather notifications (US, web). Shows nothing where the browser can't do it.
export function WeatherAlerts({ lat, lon, label, inUs }: AlertPlace & { inUs: boolean }) {
  const support = alertSupport();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (support !== 'yes') return;
    let live = true;
    // Moved abroad: stop warnings for the old address.
    if (!inUs) turnOffAlerts();
    else
      syncAlerts({ lat, lon, label }).then(
        (is) => live && setOn(is),
        () => {
          if (!live) return;
          setOn(true);
          setProblem(t("Couldn't update your notifications. They are still on for the last place they were set up for."));
        },
      );
    return () => {
      live = false;
    };
  }, [support, lat, lon, label, inUs]);

  if (!inUs || !support || (support === 'yes' && on === null)) return null;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      if (on) {
        await turnOffAlerts();
        setOn(false);
      } else if (await turnOnAlerts({ lat, lon, label })) setOn(true);
      else setProblem(t("Notifications are blocked for Kestrel. Allow them in your browser's settings for this site, then try again."));
    } catch (e) {
      console.warn('Could not turn on notifications', e);
      setProblem(t("Couldn't turn on notifications right now. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={ui.card}>
      {support === 'install' ? (
        <>
          <Text accessibilityRole="header" style={ui.cardTitle}>{t('Severe weather notifications')}</Text>
          <Text style={styles.note}>
            {t('On an iPhone or iPad, first add Kestrel to your Home Screen: tap Share, then Add to Home Screen. Open it from there, set up your plan, and turn notifications on.')}
          </Text>
        </>
      ) : (
        <SwitchRow on={!!on} onPress={toggle}>{t('Notify me of severe weather warnings')}</SwitchRow>
      )}
      {problem ? <Text accessibilityRole="alert" style={styles.problem}>{problem}</Text> : null}
      <Text style={styles.note}>
        {t('For {place} and the rest of its county, even when Kestrel is closed. They can arrive late or not at all, so keep your phone\'s own emergency alerts on too.', { place: known(label) })}
      </Text>
      <Text style={styles.source}>
        {t("Source: National Weather Service. Kestrel's server keeps only your county and weather zone codes and this browser's notification address, and deletes them when you turn this off.")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  problem: { fontFamily: fonts.body, fontSize: 14, color: colors.danger },
  source: { fontFamily: fonts.body, fontSize: 12, color: colors.subtle },
});
