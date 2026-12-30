import { nextUp } from './next';
import { buildKit } from './rules';

const kit = buildKit({ adults: 2, seniors: 0, children: 0, infants: 0, dogs: 0, cats: 0, medication: false, mobility: false }, []);
const next = (checked: string[]) => {
  const { home, buy } = nextUp(kit, checked);
  return [home?.id, buy?.id];
};

// protects=the plan suggests one free step and one purchase, water first, and moves on as things are checked until nothing is left; fails_when=a checked item is suggested again, water stops leading, an at-home item is sold as a purchase, or a leftover item is never reached; no_claim=the order suits every household
test('nextUp: water first, one free step beside it, then on through the whole kit', () => {
  expect(next([])).toEqual(['documents', 'water']);
  expect(next(['water', 'documents'])).toEqual(['flashlight', 'food']);
  const checked: string[] = [];
  for (let id = nextUp(kit, checked); id.home || id.buy; id = nextUp(kit, checked)) checked.push((id.buy ?? id.home)!.id);
  expect(checked.sort()).toEqual(kit.map((i) => i.id).sort());
});
