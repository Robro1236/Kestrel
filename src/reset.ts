import AsyncStorage from '@react-native-async-storage/async-storage';

import { turnOffAlerts } from './push';

// Not about the household: planRecorded stops a reset device being counted twice, and lang is how this person reads.
const KEEP = ['planRecorded', 'lang'];

// Erases everything the user entered. Notifications go first: they are the one thing also stored on the server.
export async function eraseDevice(): Promise<void> {
  await turnOffAlerts();
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await AsyncStorage.multiRemove(keys.filter((k) => !KEEP.includes(k))).catch(() => {});
}
