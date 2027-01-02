import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import Privacy, { SUPPORT_URL } from '../app/privacy';
import { loadPlace } from './data/location';
import es from './es';
import { setLang } from './i18n';

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useFocusEffect: () => {}, useIsFocused: () => true }));
const mockRouter = { replace: jest.fn(), push: jest.fn() };

// protects=the page the app stores link to says Kestrel isn't a government app and gives a way to reach us, in both languages; fails_when=the disclaimer or contact link goes, or a sentence here has no Spanish; no_claim=the policy is legally complete
test('privacy: disclaimer, contact link, fully translated', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await render(<Privacy />);
  expect(screen.getByText(/does not represent FEMA/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'Contact the Kestrel team' }));
  expect(open).toHaveBeenCalledWith(SUPPORT_URL);
  await screen.unmount();

  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await setLang('es', es);
  await render(<Privacy />);
  expect(screen.getByText(/No representa a FEMA/)).toBeTruthy();
  expect(warn.mock.calls).toEqual([]);
  warn.mockRestore();
  await setLang('en');
});

// protects=the promise on that page that an exact location never leaves the device; fails_when=the plan or a detail screen asks any service about more than 2 decimals; no_claim=covers the phone's own map service, which names the town
test('privacy: the plan sends the location rounded to about 1 km', async () => {
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.setItem('household', JSON.stringify({ adults: 1, seniors: 0, children: 0, infants: 0, dogs: 0, cats: 0, medication: false, mobility: false }));
  await AsyncStorage.setItem('location', JSON.stringify({ lat: 37.123456, lon: -121.987654, label: 'Tracy, California', countryCode: 'US' }));
  const fetch = jest.fn().mockRejectedValue(new TypeError('offline'));
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  const Plan = require('../app/plan').default;
  await render(<Plan />);
  const urls = () => fetch.mock.calls.map(([u]) => decodeURIComponent(String(u)));
  await waitFor(() => expect(urls().some((u) => u.includes('api.weather.gov'))).toBe(true));
  await waitFor(() => expect(urls().some((u) => u.includes('open-meteo.com'))).toBe(true));
  for (const u of urls()) expect(u).not.toMatch(/37\.123|121\.98/);

  expect(await loadPlace()).toMatchObject({ lat: 37.12, lon: -121.99, label: 'Tracy, California' });
});
