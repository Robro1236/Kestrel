import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';

import Home, { startOver } from '../app/index';
import { preparedCount } from './supabase';

// expo-font needs expo-asset, which Jest can't resolve here; fonts are a no-op in tests.
jest.mock('./useAppFonts', () => ({ useAppFonts: () => [true, null] }));
const mockReplace = jest.fn();
let mockCanGoBack = true; // not a fresh launch, so no redirect
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, canGoBack: () => mockCanGoBack }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('./supabase', () => ({ preparedCount: jest.fn().mockResolvedValue(null) }));

beforeEach(async () => {
  await AsyncStorage.clear();
  mockCanGoBack = true;
});

// Stays first: the redirect happens once per app launch, so an earlier render would use it up.
// protects=opening the app with a saved plan goes straight to /plan, and only once per launch
// fails_when=a returning user lands on the welcome page, or later visits (About Kestrel) also redirect
// no_claim=the real router's canGoBack on a deep link
test('home: a returning user opens to their plan, once', async () => {
  mockCanGoBack = false;
  await AsyncStorage.multiSet([['household', '{}'], ['location', '{}']]);
  const { unmount } = await render(<Home />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/plan'));
  await unmount();
  await render(<Home />);
  expect(await screen.findByRole('button', { name: 'View my plan' })).toBeTruthy();
  expect(mockReplace).toHaveBeenCalledTimes(1);
});

// protects=home shows "N households prepared", and hides it (no error, Start still there) when the count fails
// fails_when=the count line is missing, shows "null"/an error, or the screen waits on the count
// no_claim=does not prove the live prepared_count() RPC answers
test('home: shows the count, hides it on failure', async () => {
  jest.mocked(preparedCount).mockResolvedValueOnce(1204);
  const { unmount } = await render(<Home />);
  expect(await screen.findByText('1,204 households prepared')).toBeTruthy();
  await unmount();

  jest.mocked(preparedCount).mockResolvedValueOnce(null);
  await render(<Home />);
  expect(screen.getByRole('button', { name: 'Make my plan' })).toBeTruthy();
  await act(async () => {}); // let the failed count settle before checking it stays hidden
  expect(screen.queryByText(/prepared/)).toBeNull();
});

// protects=home has a Share with a neighbor button that opens the share sheet with the app link; fails_when=the button is missing or the shared text has no link; no_claim=the phone's share sheet itself
test('home: share with a neighbor', async () => {
  const spy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await render(<Home />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Share with a neighbor' }));
  expect(spy).toHaveBeenCalledWith({ message: expect.stringContaining('https://kestrel-tan.vercel.app') });
});

// protects=the ?start demo link clears saved answers but keeps the counted-once mark; fails_when=the household or plan survives, or the device is counted again; no_claim=the URL handling in a browser
test('home: start over clears answers but keeps the counted mark', async () => {
  await AsyncStorage.multiSet([['household', '{}'], ['location', '{}'], ['familyPlan', '{}'], ['planRecorded', 'true']]);
  await startOver();
  expect(await AsyncStorage.getAllKeys()).toEqual(['planRecorded']);
});
