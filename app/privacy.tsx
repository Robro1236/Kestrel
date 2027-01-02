import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { onHeaderScroll } from '../src/components/Header';
import { Step } from '../src/components/Steps';
import { Tap } from '../src/components/Tap';
import { t } from '../src/i18n';
import { colors, fonts, pageScroll, ui } from '../src/theme';

// The app stores link here as the privacy policy and support page (docs/STORE.md). Change what the app sends or keeps, and change this with it.
export const SUPPORT_URL = 'https://github.com/Robro1236/Kestrel/issues';

type Topic = { title: string; lines: string[]; links?: [string, string][] };
const TOPICS: Topic[] = [
  {
    title: 'Not a government app',
    lines: [
      'Kestrel is an independent project. It does not represent FEMA, the National Weather Service, the EPA or any other government agency, and none of them endorse it.',
      'In an emergency, call 911 and follow your local officials.',
      'Kestrel gives general safety information, not medical advice. Ask a doctor about medicines, formula and medical devices.',
    ],
  },
  {
    title: 'What stays on this device',
    lines: [
      'Who lives with you, your checklist, and everything on your family plan card: names, phones, medical needs and photos.',
      'We never receive any of it. It leaves this device only when you print it, share it or email it.',
    ],
  },
  {
    title: 'What is sent, and why',
    lines: [
      "Your approximate location, rounded to about 1 km (0.6 miles). It goes to Kestrel's server, the National Weather Service, the EPA water system map and Open-Meteo to find the risks, warnings, air quality and help for that area.",
      'The ZIP code or city you type goes to Zippopotam.us or Open-Meteo to find the place.',
      "If you use your location in the phone app, your phone's own map service (Apple or Google) turns it into a town name.",
      'When you finish your first plan, 1 is added to the number of households prepared. Nothing about you goes with it.',
      'On the website, if you turn on severe weather notifications: the codes of your county and weather zones, and the address your browser gives us to notify you.',
      'As with any app or website, the services that answer can see your IP address.',
    ],
  },
  {
    title: 'What our server keeps',
    lines: [
      'The results for each area of about 1 km, for about 30 days, so the next lookup there is fast. They are not linked to you or your device.',
      'Your notification address and zones, until you turn notifications off.',
      'No accounts, no ads, no tracking, and we never sell data. Supabase runs our server and Vercel hosts the website.',
    ],
  },
  {
    title: 'Erase your data',
    lines: [
      'Open the menu and tap Reset this device. It erases everything you entered and turns off weather notifications.',
      "You can turn off location or notifications for Kestrel at any time in your device's settings.",
      'Kestrel is made for adults planning for their household. What you write about children stays on this device too.',
    ],
  },
  {
    title: 'Where the facts come from',
    lines: ['Each card in the app names its source. These are the main ones:'],
    links: [
      ['Ready.gov: kits, plans and safety steps', 'https://www.ready.gov/'],
      ['FEMA: local risks, disaster history and open shelters', 'https://www.fema.gov/'],
      ['National Weather Service: weather warnings', 'https://www.weather.gov/'],
      ['CDC: safe water in an emergency', 'https://www.cdc.gov/water-emergency/about/index.html'],
      ['EPA: water system records', 'https://echo.epa.gov/'],
      ['CMS: hospitals with an emergency room', 'https://www.cms.gov/'],
      ['OpenStreetMap contributors: nearby places', 'https://www.openstreetmap.org/copyright'],
      ['Open-Meteo: air quality and elevation', 'https://open-meteo.com/'],
    ],
  },
  {
    title: 'Questions or problems',
    lines: ['Write to us on GitHub. That page is public, so leave out phone numbers, addresses and medical details.'],
    links: [['Contact the Kestrel team', SUPPORT_URL]],
  },
];

// Works before setup and without a saved plan: the stores and their reviewers open it directly.
export default function PrivacyScreen() {
  return (
    <ScrollView style={pageScroll} onScroll={onHeaderScroll} scrollEventThrottle={16} contentContainerStyle={ui.screen}>
      <View style={styles.head}>
        <Text style={ui.eyebrow}>{t('Updated January 1, 2027')}</Text>
        <Text accessibilityRole="header" style={ui.pageTitle}>{t('Privacy and sources')}</Text>
      </View>
      {TOPICS.map((topic) => (
        <View key={topic.title} style={ui.card}>
          <Text accessibilityRole="header" style={ui.cardTitle}>{t(topic.title)}</Text>
          {topic.lines.map((l) => (
            <Step key={l}>
              <Text style={styles.text}>{t(l)}</Text>
            </Step>
          ))}
          {topic.links?.map(([label, url]) => (
            <Tap key={url} accessibilityRole="link" onPress={() => Linking.openURL(url)} style={styles.linkHit}>
              <Text style={styles.link}>{t(label)}</Text>
            </Tap>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 4, paddingTop: 8, gap: 2 },
  text: { fontFamily: fonts.body, fontSize: 15, color: colors.text },
  linkHit: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { fontFamily: fonts.semi, color: colors.primary, textDecorationLine: 'underline', fontSize: 15 },
});
