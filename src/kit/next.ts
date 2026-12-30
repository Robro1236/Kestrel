import type { KitItem } from './rules';

// The order follows Ready.gov's "Low and No Cost Preparedness": start with what is already at home,
// then add an item on each shopping trip. Water leads because the kit needs the most of it.
const AT_HOME = ['documents', 'medication-list', 'flashlight', 'can-opener', 'pet-records', 'eq-shoes', 'winter-blankets'];
const BUY_FIRST = ['water', 'food', 'medications', 'formula', 'first-aid', 'radio', 'fire-n95'];

// The one free step and the one purchase to do next; either is missing once there are none left.
export function nextUp(kit: KitItem[], checked: string[]): { home?: KitItem; buy?: KitItem } {
  const left = kit.filter((i) => !i.tip && !checked.includes(i.id));
  const first = (ids: string[]) => ids.flatMap((id) => left.filter((i) => i.id === id))[0];
  return { home: first(AT_HOME), buy: first(BUY_FIRST) ?? left.find((i) => !AT_HOME.includes(i.id)) };
}
