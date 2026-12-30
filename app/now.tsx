import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { onHeaderScroll } from '../src/components/Header';
import { Icon } from '../src/components/Icon';
import { Loading } from '../src/components/Loading';
import { erByTown, fetchNearby, telUrl, titleCase, type PlacesResult } from '../src/components/NearbyHelp';
import { PageHeader } from '../src/components/PageHeader';
import { Step } from '../src/components/Steps';
import { Tap } from '../src/components/Tap';
import { localDay } from '../src/date';
import { EMERGENCIES, pickFromAlerts, STEPS_CHECKED, STEPS_CHECKED_ES } from '../src/kit/emergencies';
import { buildKit } from '../src/kit/rules';
import { load, saveResult } from '../src/storage';
import { useLocalArea } from '../src/useLocalArea';
import { getLang, known, t } from '../src/i18n';
import { colors, fonts, ui, pageScroll } from '../src/theme';
import { distanceKm, type Category } from '../supabase/functions/lookup/places';

const CALL: [Category, string][] = [['hospital', 'Hospital'], ['police', 'Police'], ['fire_station', 'Fire station']];

// "What's happening?": pick an emergency (or get it picked from an active NWS warning) and see what to do, what to grab, who to call.
export default function NowScreen() {
  const a = useLocalArea();
  const router = useRouter();
  const [chosen, setChosen] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [places, setPlaces] = useState<PlacesResult | null>(null);
  useEffect(() => {
    load<string[]>('checked').then((c) => setChecked(c ?? []));
  }, []);

  // Phone numbers: the saved copy for this place shows at once (and offline), and a fresh lookup replaces it,
  // as Nearby help does: a saved copy can be old or a stale fallback without ER numbers.
  const lat = a?.place.lat;
  const lon = a?.place.lon;
  const saved = a?.places && lat != null && lon != null && distanceKm(a.places.lat, a.places.lon, lat, lon) <= 1 ? a.places : null;
  useEffect(() => {
    if (lat == null || lon == null) return;
    let live = true;
    setPlaces(null); // a fresh result for the previous place must not stand in for this one
    fetchNearby(lat, lon).then(
      (r) => {
        if (live) setPlaces(r);
        saveResult('places', r);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [lat, lon]);

  if (!a) return <Loading />;
  const auto = a.warnings ? pickFromAlerts(a.warnings.alerts) : null;
  const pickedId = chosen ?? auto?.emergency.id ?? null;
  const e = EMERGENCIES.find((x) => x.id === pickedId) ?? null;
  const kit = buildKit(a.household, a.area?.hazards ?? []).filter((i) => !i.tip);
  const grab = e ? e.kit.flatMap((id) => kit.filter((i) => i.id === id)) : [];
  const got = grab.filter((i) => checked.includes(i.id)).length;
  const result = places ?? saved;
  const near = result?.places ?? [];
  const calls = CALL.flatMap(([cat, english]) => {
    const label = t(english);
    // places come sorted by distance; take the nearest one with a number.
    // OSM tags clinics and medical offices as hospitals, so a hospital must have matched the official ER list (phone_source 'cms').
    const p = near.find((x) => x.category === cat && x.phone && (cat !== 'hospital' || x.phone_source === 'cms'));
    if (p) return [{ label, name: p.name ?? label, phone: p.phone!, src: p.phone_source === 'cms' ? t('CMS hospital list') : 'OpenStreetMap' }];
    if (cat !== 'hospital') return [];
    // No nearby ER: one in the same county from the official list, same town first; outside the US, the nearest OSM hospital.
    const er = erByTown(result, a?.place.label)[0];
    if (er) return [{ label, name: titleCase(er.name), phone: er.phone, src: t('CMS hospital list') }];
    const h = near.find((x) => x.category === cat && x.phone);
    return h ? [{ label, name: h.name ?? label, phone: h.phone!, src: 'OpenStreetMap' }] : [];
  });

  return (
    <ScrollView style={pageScroll} onScroll={onHeaderScroll} scrollEventThrottle={16} contentContainerStyle={ui.screen}>
      <PageHeader title={t("What's happening?")} place={a.place.label} />
      <View style={styles.chips}>
        {EMERGENCIES.map((x) => (
          <Tap
            key={x.id}
            accessibilityRole="radio"
            aria-checked={x.id === pickedId}
            onPress={() => setChosen(x.id)}
            style={[styles.chip, x.id === pickedId && styles.chipOn]}
          >
            <Text style={[styles.chipText, x.id === pickedId && styles.chipTextOn]}>{t(x.label)}</Text>
          </Tap>
        ))}
      </View>
      {auto && pickedId === auto.emergency.id && a.warnings ? (
        <Text style={styles.why}>
          {t('Picked for you: the National Weather Service has an active {event} here (checked {date}).', { event: known(auto.alert.event), date: localDay(a.warnings.fetched_at) })}
        </Text>
      ) : !e ? (
        <Text style={styles.why}>{t('Pick what is happening to see what to do now.')}</Text>
      ) : null}

      {e ? (
        <>
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.cardTitle}>{t('Do this now')}</Text>
            {e.steps.map((s, i) => (
              <Step key={s} n={i + 1}>
                <Text style={styles.text}>{t(s)}</Text>
              </Step>
            ))}
            <Tap accessibilityRole="link" onPress={() => Linking.openURL(t(e.url))} style={styles.linkHit}>
              <Text style={styles.source}>{t('Source: Ready.gov, {page}, checked {date}.', { page: t(e.page), date: getLang() === 'es' ? STEPS_CHECKED_ES : STEPS_CHECKED })}</Text>
            </Tap>
          </View>

          <View style={ui.card}>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={ui.cardTitle}>{t('Grab from your kit')}</Text>
              <Text style={styles.count}>{t('{n} of {total} packed', { n: got, total: grab.length })}</Text>
            </View>
            {grab.map((i) => {
              const has = checked.includes(i.id);
              return (
                <View key={i.id} style={styles.item} accessibilityLabel={`${i.label}, ${has ? t('packed') : t('not packed')}`}>
                  <View style={[styles.box, has && styles.boxOn]}>{has ? <Icon name="check" size={14} color={colors.surface} /> : null}</View>
                  <Text style={[styles.text, styles.grow]}>{i.label}</Text>
                  {has ? null : <Text style={styles.missing}>{t('Not packed')}</Text>}
                </View>
              );
            })}
          </View>

          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.cardTitle}>{t('Who to call')}</Text>
            {a.inUs ? (
              <Tap accessibilityRole="link" accessibilityLabel={t('Call 911')} onPress={() => Linking.openURL('tel:911')} style={[styles.call, styles.call911]}>
                <Text style={styles.call911Text}>{t('Call 911')}</Text>
                <Text style={styles.call911Sub}>{t('Life in danger, fire, or crime')}</Text>
              </Tap>
            ) : (
              <Text style={styles.text}>{t('For life-threatening danger, call your local emergency number.')}</Text>
            )}
            {calls.map((c) => (
              <Tap key={c.label} accessibilityRole="link" accessibilityLabel={t('Call {name}, {phone}', { name: c.name, phone: c.phone })} onPress={() => Linking.openURL(telUrl(c.phone))} style={styles.call}>
                <Text style={styles.callLabel}>{c.label} · {c.src}</Text>
                <Text style={styles.text}>{c.name}, <Text style={styles.phone}>{c.phone}</Text></Text>
              </Tap>
            ))}
            <Text style={styles.source}>
              {calls.length ? t('These are main office lines, not emergency dispatch.') : t('No nearby office numbers found.')}
            </Text>
            <Tap accessibilityRole="link" onPress={() => router.navigate('/help')} style={styles.linkHit}>
              <Text style={styles.link}>{t('All nearby help')}</Text>
            </Tap>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semi, fontSize: 15, color: colors.text },
  chipTextOn: { color: colors.surface },
  why: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, paddingHorizontal: 4 },
  text: { fontFamily: fonts.body, fontSize: 15, color: colors.text },
  grow: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  count: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  missing: { fontFamily: fonts.semi, fontSize: 13, color: colors.warn },
  call: { minHeight: 44, justifyContent: 'center', gap: 2 },
  call911: { backgroundColor: colors.danger, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  call911Text: { fontFamily: fonts.bold, fontSize: 18, color: colors.surface },
  call911Sub: { fontFamily: fonts.body, fontSize: 13, color: colors.surface },
  callLabel: { fontFamily: fonts.semi, fontSize: 13, color: colors.subtle },
  phone: { fontFamily: fonts.semi, color: colors.primary, textDecorationLine: 'underline', fontVariant: ['tabular-nums'] },
  linkHit: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { fontFamily: fonts.semi, color: colors.primary, textDecorationLine: 'underline', fontSize: 15 },
  source: { fontFamily: fonts.body, fontSize: 12, color: colors.subtle },
});
