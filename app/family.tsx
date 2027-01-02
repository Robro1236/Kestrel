import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, ScrollView, Share, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { onHeaderScroll } from '../src/components/Header';
import { Icon } from '../src/components/Icon';
import { Tap } from '../src/components/Tap';
import { styles } from '../src/components/familyCardStyles';
import type { Household } from '../src/kit/rules';
import { getLang, t } from '../src/i18n';
import { colors, pageScroll } from '../src/theme';
import { load, save } from '../src/storage';

// Fields follow Ready.gov's family emergency communication plan (https://www.ready.gov/plan).
export type FamilyPlan = {
  nearHome: string;
  outsideArea: string;
  contactName: string;
  contactPhone: string;
  contacts: string;
  medical: string;
  doctors: string;
  insurance: string;
  schools: string;
  pets: string;
  shutoffs: string;
  homeInsurance: string;
  zone: string;
};

export const EMPTY_PLAN: FamilyPlan = {
  nearHome: '', outsideArea: '', contactName: '', contactPhone: '', contacts: '',
  medical: '', doctors: '', insurance: '', schools: '', pets: '', shutoffs: '', homeInsurance: '', zone: '',
};

// On every card. Poison Help is the US national line (HRSA, https://poisonhelp.hrsa.gov), checked 2026-11-15.
export const KEY_NUMBERS = 'Emergency: 911. Poison Help: 1-800-222-1222 (US, 24 hours).';

const FIELDS: { key: keyof FamilyPlan; label: string; hint?: string; multiline?: boolean; phone?: boolean }[] = [
  { key: 'nearHome', label: 'Meeting place near home', hint: 'e.g. the mailbox at the corner, for a fire at home' },
  { key: 'outsideArea', label: 'Meeting place outside the neighborhood', hint: "e.g. a library or a friend's house, if you can't get home" },
  { key: 'contactName', label: 'Out-of-area contact', hint: 'Someone in another town everyone checks in with. Calls to them can get through when local lines are busy.' },
  { key: 'contactPhone', label: 'Their phone', phone: true },
  { key: 'contacts', label: 'Household phones', hint: 'One per line: name and number.', multiline: true },
  { key: 'medical', label: 'Medical needs', hint: "Each person's allergies, medicines and doses, conditions, and medical devices.", multiline: true },
  { key: 'doctors', label: 'Doctors and pharmacy', hint: 'Name and phone for each.', multiline: true },
  { key: 'insurance', label: 'Insurance', hint: 'Health, and home or renters: company, policy number and phone.', multiline: true },
  { key: 'schools', label: 'School, childcare and work', hint: 'Phone for each, and where they take people in an emergency.', multiline: true },
  { key: 'pets', label: 'Pet details', hint: "Names, microchip numbers, the vet's phone, and a pet-friendly place to stay.", multiline: true },
  { key: 'shutoffs', label: 'Utility shutoffs', hint: 'Where the main water valve, gas meter and electric panel are, and any tool you need.', multiline: true },
  { key: 'homeInsurance', label: 'Home or renters insurance', hint: 'Company, policy number and phone.', multiline: true },
  { key: 'zone', label: 'Evacuation zone', hint: "Your county's code for where you live. Look it up on your county's evacuation map." },
];

// One card per topic (docs/DESIGN.md).
const GROUPS: [string, (keyof FamilyPlan)[]][] = [
  ['Where to meet', ['nearHome', 'outsideArea']],
  ['Who to call', ['contactName', 'contactPhone', 'contacts']],
  ['Health', ['medical', 'doctors', 'insurance']],
  ['School and work', ['schools']],
  ['Pets', ['pets']],
  ['Your home', ['shutoffs', 'homeInsurance', 'zone']],
];

// "Dog", "Dog 2", "Cat": one photo slot per pet in the household.
export function petSlots(h: Pick<Household, 'dogs' | 'cats' | 'otherPets'> | null): string[] {
  const n = (kind: string, count: number) => Array.from({ length: count }, (_, i) => (i ? `${t(kind)} ${i + 1}` : t(kind)));
  return [...n('Dog', h?.dogs ?? 0), ...n('Cat', h?.cats ?? 0), ...n('Pet', h?.otherPets ?? 0)];
}

// One page per person: their phone, health and school or work. The rest of the card is shared.
export type Member = { name: string; phone: string; medical: string; doctors: string; insurance: string; school: string; photo: string };
const EMPTY_MEMBER: Member = { name: '', phone: '', medical: '', doctors: '', insurance: '', school: '', photo: '' };
type Kind = 'adult' | 'senior' | 'child' | 'infant';
// The household's phones, health and school fields move onto each person's page; kept if already filled in.
const PER_PERSON: (keyof FamilyPlan)[] = ['contacts', 'medical', 'doctors', 'insurance', 'schools'];
// Without a household, the one Insurance field covers the home too.
const hiddenWhenEmpty = (perPerson: boolean) => (perPerson ? PER_PERSON : ['homeInsurance']);

// "Adult", "Adult 2", "Child": one page per person in the household.
export function memberSlots(h: Partial<Household> | null): { kind: Kind; label: string }[] {
  const kinds: [Kind, string, number][] = [['adult', 'Adult', h?.adults ?? 0], ['senior', 'Senior', h?.seniors ?? 0], ['child', 'Child', h?.children ?? 0], ['infant', 'Infant', h?.infants ?? 0]];
  return kinds.flatMap(([kind, label, n]) => Array.from({ length: n }, (_, i) => ({ kind, label: i ? `${t(label)} ${i + 1}` : t(label) })));
}

// A person's page as label/value rows, for printing and sharing.
export type MemberPage = { name: string; rows: [string, string][]; photo?: string };

const plural = (n: number, one: string, many = `${one}s`) => t(`{n} ${n === 1 ? one : many}`, { n });

// "2 adults, 1 infant, 1 dog" for the card's header.
export function householdSummary(h: Household): string {
  const parts: [number, string, string?][] = [[h.adults, 'adult'], [h.seniors, 'senior'], [h.children, 'child', 'children'], [h.infants, 'infant'], [h.dogs, 'dog'], [h.cats, 'cat'], [h.otherPets ?? 0, 'other pet']];
  return parts.filter(([n]) => n > 0).map(([n, one, many]) => plural(n, one, many)).join(', ');
}

// Section titles and hints that fit this household. Without a household, the general card.
export function tailor(h: Household | null): { titles: Record<string, string>; hints: Partial<Record<keyof FamilyPlan, string>> } {
  if (!h) return { titles: {}, hints: {} };
  const people = h.adults + h.seniors + h.children + h.infants;
  const hints: Partial<Record<keyof FamilyPlan, string>> = {};
  if (people > 1) hints.contacts = t('One per line: name and number for each of the {n} people.', { n: people });
  const medical = [
    h.medication ? 'Someone takes daily medicine: list each one and the dose.' : '',
    h.mobility ? 'Someone needs help to get around: note who helps them leave and any equipment they use.' : '',
    h.infants ? "The baby's formula, food and any medicine." : '',
  ].filter(Boolean).map((s) => t(s));
  if (medical.length) hints.medical = `${t('Allergies, medicines and doses, conditions, and medical devices.')} ${medical.join(' ')}`;
  const kids = h.children + h.infants > 0;
  if (!kids) hints.schools = t('Phone for each workplace, and where they take people in an emergency.');
  return { titles: kids ? {} : { 'School and work': 'Work' }, hints };
}

// Shrinks the photo so a few fit in browser storage (~5 MB) and on the printed card.
async function pickPhoto(): Promise<string | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
  if (r.canceled) return null;
  const ref = await ImageManipulator.manipulate(r.assets[0].uri).resize({ width: 480 }).renderAsync();
  const out = await ref.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
  return `data:image/jpeg;base64,${out.base64}`;
}

// Plain text of the filled-in fields, for sharing from a phone.
export function planText(p: FamilyPlan, members: MemberPage[] = []): string {
  const lines = FIELDS.filter((f) => p[f.key].trim()).map((f) => `${t(f.label)}: ${p[f.key].trim()}`);
  const people = members.flatMap((m) => m.rows.filter(([, v]) => v.trim()).map(([l, v]) => `${m.name}, ${l.toLowerCase()}: ${v.trim()}`));
  return [t('Our family emergency plan'), ...lines, ...people].join('\n');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// Printable page of the card. Empty fields stay as blank lines to fill in by hand. Typed text is escaped.
// Pets are left off for a household without any; pet photos print under the Pets line. Only our own JPEG data URLs are printed.
// With members, each person gets their own section after the shared one.
export function cardHtml(p: FamilyPlan, { pets = true, photos = [], members }: { pets?: boolean; photos?: string[]; members?: MemberPage[] } = {}): string {
  const jpeg = (u?: string) => !!u?.startsWith('data:image/jpeg;base64,');
  const imgs = photos.filter(jpeg).map((u) => `<img src="${esc(u)}" alt="">`).join('');
  const row = (label: string, value: string) => `<dt>${esc(label)}</dt><dd>${esc(value.trim()).replace(/\n/g, '<br>')}</dd>`;
  const rows = FIELDS.filter((f) => (pets || f.key !== 'pets') && (!hiddenWhenEmpty(!!members).includes(f.key) || p[f.key].trim()))
    .map((f) => `${row(t(f.label), p[f.key])}${f.key === 'pets' && imgs ? `<dd class="photos">${imgs}</dd>` : ''}`)
    .join('');
  const people = (members ?? []).map((m) => `<h2>${esc(m.name)}</h2>${jpeg(m.photo) ? `<div class="photos"><img src="${esc(m.photo!)}" alt=""></div>` : ''}<dl>${m.rows.map(([l, v]) => row(l, v)).join('')}</dl>`).join('');
  return `<!DOCTYPE html><html lang="${getLang()}"><head><title>${esc(t('Family emergency plan'))}</title><style>
body{font:14px/1.45 system-ui,sans-serif;color:#0f172a;margin:32px}h1{font-size:22px;margin:0 0 16px}
dt{font-weight:700;margin-top:14px}dd{margin:4px 0 0;min-height:22px;border-bottom:1px solid #94a3b8;padding-bottom:4px}
p{color:#64748b;font-size:11px;margin-top:24px}.photos{border:0}h2{font-size:17px;margin:24px 0 0}.photos img{width:120px;height:120px;object-fit:cover;border-radius:8px;margin:6px 8px 0 0}</style></head><body><h1>${esc(t('Our family emergency plan'))}</h1><dl>${rows}</dl>${people}
<h2 style="font-size:15px;margin-top:20px">${esc(t(KEY_NUMBERS))}</h2>
<p>${esc(t('Source: Ready.gov, Make a Plan and Pets; Poison Help, HRSA. Made with Kestrel.'))}</p></body></html>`;
}

// The app scrolls inside a fixed-height view, so window.print() would print one clipped screen. Print a plain copy from a hidden frame.
function printWeb(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.onafterprint = () => frame.remove();
  win.focus();
  win.print();
}

export default function Family() {
  const router = useRouter();
  const [plan, setPlan] = useState<FamilyPlan>(EMPTY_PLAN);
  const [household, setHousehold] = useState<Household | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [who, setWho] = useState(0);

  useEffect(() => {
    load<FamilyPlan>('familyPlan').then((p) => p && setPlan({ ...EMPTY_PLAN, ...p }));
    load<Household>('household').then(setHousehold);
    load<string[]>('petPhotos').then((p) => p && setPhotos(p));
    load<Member[]>('familyMembers').then((m) => m && setMembers(m));
  }, []);

  const set = (key: keyof FamilyPlan, value: string) =>
    setPlan((p) => {
      const next = { ...p, [key]: value };
      save('familyPlan', next);
      return next;
    });

  const slots = petSlots(household);
  const { titles, hints } = tailor(household);
  // Shown when we don't know the household yet, for a household with pets, and for anyone who already filled it in.
  const hasPets = !household || slots.length > 0 || !!plan.pets.trim() || photos.some(Boolean);
  const people = memberSlots(household);
  const perPerson = people.length > 0;
  const member = (i: number): Member => ({ ...EMPTY_MEMBER, ...members[i] });
  const nameOf = (i: number) => member(i).name.trim() || people[i].label;
  const schoolLabel = (k: Kind) => t(k === 'child' ? 'School' : k === 'infant' ? 'Childcare' : titles['School and work'] ?? 'School and work');
  // A baby has no phone of their own.
  const pages: MemberPage[] = people.map((pp, i) => ({ name: nameOf(i), rows: [
    ...(pp.kind === 'infant' ? [] : [[t('Phone'), member(i).phone] as [string, string]]), [t('Medical needs'), member(i).medical], [t('Doctors and pharmacy'), member(i).doctors],
    [t('Health insurance'), member(i).insurance], [schoolLabel(pp.kind), member(i).school],
  ], photo: member(i).photo }));
  const setMember = (key: keyof Member, value: string) =>
    setMembers((ms) => {
      const next = [...ms];
      next[who] = { ...member(who), [key]: value };
      save('familyMembers', next);
      return next;
    });
  // On a per-person card, the shared phones, health and school fields show only if they were filled in before.
  const shown = (keys: (keyof FamilyPlan)[]) => FIELDS.filter((f) => keys.includes(f.key) && (!hiddenWhenEmpty(perPerson).includes(f.key) || plan[f.key].trim()));

  const setPhoto = (i: number, uri: string) =>
    setPhotos((ps) => {
      const next = [...ps];
      next[i] = uri;
      save('petPhotos', next);
      return next;
    });
  const addPhoto = async (i: number) => {
    setPhotoError(null);
    try {
      const uri = await pickPhoto();
      if (uri) setPhoto(i, uri);
    } catch {
      setPhotoError(t("Couldn't add that photo. Try another one."));
    }
  };
  const [memberPhotoError, setMemberPhotoError] = useState(false);
  const addMemberPhoto = async () => {
    setMemberPhotoError(false);
    try {
      const uri = await pickPhoto();
      if (uri) setMember('photo', uri);
    } catch {
      setMemberPhotoError(true);
    }
  };

  const print = () =>
    Platform.OS === 'web' ? printWeb(cardHtml(plan, { pets: hasPets, photos, members: perPerson ? pages : undefined })) : Share.share({ message: `${planText(plan, pages)}\n${t(KEY_NUMBERS)}` });

  // The person picks who gets it in their own mail app.
  // On web, Linking opens mailto in a new tab that phone browsers close at once; same-tab navigation hands it to the mail app.
  const email = () => {
    const subject = t('Our family emergency plan');
    const body = `${planText(plan, pages)}\n${t(KEY_NUMBERS)}`;
    // mailto can't carry attachments; phone browsers can share the printable card as a file, and Mail attaches it.
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
      const card = new File([cardHtml(plan, { pets: hasPets, photos, members: perPerson ? pages : undefined })], 'family-emergency-plan.html', { type: 'text/html' });
      if (navigator.canShare?.({ files: [card] })) return void navigator.share({ files: [card], title: subject, text: body }).catch(() => {});
    }
    const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.href = url;
    else Linking.openURL(url).catch(() => void print()); // no mail app on this phone: the share sheet still gets the card out
  };

  // Android: edge-to-edge stops the window resizing for the keyboard, so lift the form ourselves. iOS uses automaticallyAdjustKeyboardInsets.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'android' ? 'height' : undefined} enabled={Platform.OS === 'android'}>
    <ScrollView style={pageScroll} onScroll={onHeaderScroll} scrollEventThrottle={16} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>{t('Family plan card')}</Text>
        <Text style={styles.note}>{t('Fill it in together, then print it or share it so everyone has a copy. It is saved on this device only.')}</Text>
        <Text style={styles.label}>{t(KEY_NUMBERS)}</Text>
        <Text style={styles.note}>{household ? t('Made for your household: {who}.', { who: householdSummary(household) }) : t('Set up your household and this card fits who lives with you.')}</Text>
        <Tap accessibilityRole="link" onPress={() => router.push('/setup')} style={styles.linkHit}>
          <Text style={styles.link}>{household ? t('Edit household') : t('Set up household')}</Text>
        </Tap>
      </View>

      {perPerson && people[who] ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.groupTitle}>{t('Each person')}</Text>
          <Text style={styles.hint}>{t('A page for each person in your household. Tap a name to switch. Print puts everyone on one card.')}</Text>
          <View style={styles.chips}>
            {people.map((pp, i) => (
              <Tap key={pp.label} accessibilityRole="tab" aria-selected={i === who} onPress={() => setWho(i)} style={[styles.chip, i === who && styles.chipOn]}>
                <Text style={[styles.chipText, i === who && styles.chipTextOn]}>{nameOf(i)}</Text>
              </Tap>
            ))}
          </View>
          {([
            ['name', t('Name'), t('e.g. Dad, or their first name.'), false],
            ['phone', t('Phone'), t('Their cell phone, if they have one.'), false, true],
            ['medical', t('Medical needs'), hints.medical ?? t('Allergies, medicines and doses, conditions, and medical devices.'), true],
            ['doctors', t('Doctors and pharmacy'), t('Name and phone for each.'), true],
            ['insurance', t('Health insurance'), t('Company, policy number and phone.'), true],
            ['school', schoolLabel(people[who].kind), t('Phone, and where they take people in an emergency.'), true],
          ] as [keyof Member, string, string, boolean, boolean?][]).filter(([key]) => key !== 'phone' || people[who].kind !== 'infant').map(([key, label, hint, multiline, phone]) => (
            <View key={key} style={styles.field}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.hint}>{hint}</Text>
              <TextInput
                accessibilityLabel={`${label}, ${people[who].label}`}
                style={[styles.input, multiline && styles.multiline]}
                value={member(who)[key]}
                onChangeText={(v) => setMember(key, v)}
                multiline={multiline}
                keyboardType={phone ? 'phone-pad' : 'default'}
              />
            </View>
          ))}
          <View style={styles.field}>
            <Text style={styles.label}>{t('Photo')}</Text>
            <Text style={styles.hint}>{t('A recent photo, in case you get separated.')}</Text>
            <View style={styles.photos}>
              {member(who).photo ? (
                <View>
                  <Image source={{ uri: member(who).photo }} style={styles.photo} accessibilityLabel={`${t('Photo')}, ${people[who].label}`} />
                  <Tap accessibilityRole="button" accessibilityLabel={`${t('Remove photo')}, ${people[who].label}`} onPress={() => setMember('photo', '')} style={styles.removePhoto}>
                    <View style={styles.removeDot}>
                      <Icon name="close" size={14} color={colors.surface} />
                    </View>
                  </Tap>
                </View>
              ) : (
                <Tap accessibilityRole="button" accessibilityLabel={`${t('Add a photo')}, ${people[who].label}`} onPress={addMemberPhoto} style={[styles.photo, styles.addPhoto]}>
                  <Icon name="plus" size={22} color={colors.primary} />
                  <Text style={styles.addPhotoText}>{t('Add photo')}</Text>
                </Tap>
              )}
            </View>
            {memberPhotoError ? <Text style={styles.error}>{t("Couldn't add that photo. Try another one.")}</Text> : null}
          </View>
          {who < people.length - 1 ? (
            <Tap accessibilityRole="button" onPress={() => setWho(who + 1)} style={styles.next}>
              <Text style={styles.nextText}>{t('Next: {name}', { name: nameOf(who + 1) })}</Text>
              <Icon name="chevronRight" size={18} color={colors.primary} />
            </Tap>
          ) : null}
        </View>
      ) : null}

      {GROUPS.filter(([title, keys]) => (title === 'Pets' ? hasPets : shown(keys).length > 0)).map(([title, keys]) => (
        <View key={title} style={styles.card}>
          <Text accessibilityRole="header" style={styles.groupTitle}>{t(titles[title] ?? title)}</Text>
          {shown(keys).map((f) => (
            <View key={f.key} style={styles.field}>
              <Text style={styles.label} nativeID={`label-${f.key}`}>{t(f.label)}</Text>
              {hints[f.key] || f.hint ? <Text style={styles.hint}>{hints[f.key] ?? t(f.hint!)}</Text> : null}
              <TextInput
                accessibilityLabel={t(f.label)}
                aria-labelledby={`label-${f.key}`}
                style={[styles.input, f.multiline && styles.multiline]}
                value={plan[f.key]}
                onChangeText={(v) => set(f.key, v)}
                multiline={f.multiline}
                keyboardType={f.phone ? 'phone-pad' : 'default'}
              />
            </View>
          ))}
          {title === 'Pets' ? (
            <View style={styles.field}>
              <Text style={styles.label}>{t('Photos')}</Text>
              <Text style={styles.hint}>{t("A recent photo of each pet, ideally with you in it, helps prove they're yours and helps others find them if you get separated.")}</Text>
              <View style={styles.photos}>
                {(slots.length ? slots : [t('Pet')]).map((name, i) => (
                  <View key={name} style={styles.photoSlot}>
                    {photos[i] ? (
                      <View>
                        <Image source={{ uri: photos[i] }} style={styles.photo} accessibilityLabel={t('Photo of {name}', { name: name.toLowerCase() })} />
                        <Tap accessibilityRole="button" accessibilityLabel={t('Remove photo of {name}', { name: name.toLowerCase() })} onPress={() => setPhoto(i, '')} style={styles.removePhoto}>
                          <View style={styles.removeDot}>
                            <Icon name="close" size={14} color={colors.surface} />
                          </View>
                        </Tap>
                      </View>
                    ) : (
                      <Tap accessibilityRole="button" accessibilityLabel={t('Add a photo of {name}', { name: name.toLowerCase() })} onPress={() => addPhoto(i)} style={[styles.photo, styles.addPhoto]}>
                        <Icon name="plus" size={22} color={colors.primary} />
                        <Text style={styles.addPhotoText}>{t('Add photo')}</Text>
                      </Tap>
                    )}
                    <Text style={styles.photoName}>{name}</Text>
                  </View>
                ))}
              </View>
              {photoError ? <Text style={styles.error}>{photoError}</Text> : null}
            </View>
          ) : null}
        </View>
      ))}

      {!hasPets ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.groupTitle}>{t('Pets')}</Text>
          <Text style={styles.note}>{t('No pets in your household. Add them and you get a section for their details and photos.')}</Text>
          <Tap accessibilityRole="link" onPress={() => router.push('/setup')} style={styles.linkHit}>
            <Text style={styles.link}>{t('Add pets')}</Text>
          </Tap>
        </View>
      ) : null}

      <Tap accessibilityRole="button" style={styles.primary} onPress={print}>
        <Text style={styles.primaryText}>{Platform.OS === 'web' ? t('Print') : t('Share')}</Text>
      </Tap>
      <Tap accessibilityRole="button" style={[styles.next, { marginTop: 12 }]} onPress={email}>
        <Text style={styles.nextText}>{t('Email the card')}</Text>
      </Tap>
      <Tap accessibilityRole="link" onPress={() => router.dismissTo('/plan')} style={styles.linkHit}>
        <Text style={styles.link}>{t('Back to your plan')}</Text>
      </Tap>
      <Text style={styles.source}>{t('Source: Ready.gov, Make a Plan and Pets.')}</Text>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
