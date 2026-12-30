import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import ts from 'typescript';

import es from './es';
import { chooseLang, getLang, known, rich, setLang, t } from './i18n';
import { EMERGENCIES } from './kit/emergencies';
import { HAZARD_ADVICE } from './kit/hazardAdvice';
import { buildKit } from './kit/rules';
import { load } from './storage';

const { readdirSync, readFileSync } = require('fs');

afterEach(() => setLang('en'));

const sources = ['app', 'src'].flatMap((d) =>
  (readdirSync(d, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|^es\.ts$/.test(f)).map((f) => `${d}/${f}`),
);

// protects=every sentence passed to t() or rich() has Spanish, and no translation drops or invents a {value}; fails_when=someone adds or edits English text without src/es.ts, or a translation loses a number; no_claim=the Spanish is well written
test('es: covers every t() string, with the same placeholders', () => {
  const missing: string[] = [];
  let found = 0;
  for (const f of sources) {
    const file = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
    const literals = (n: ts.Node): string[] =>
      ts.isStringLiteralLike(n) ? [n.text] : ts.isConditionalExpression(n) ? [...literals(n.whenTrue), ...literals(n.whenFalse)] : [];
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && /^(t|rich)$/.test(n.expression.getText()) && n.arguments.length)
        for (const s of literals(n.arguments[0])) {
          found++;
          if (!Object.hasOwn(es, s)) missing.push(`${f}: ${s}`);
        }
      ts.forEachChild(n, visit);
    };
    visit(file);
  }
  expect(found).toBeGreaterThan(200); // the scan really reads the source
  expect(missing).toEqual([]);
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  expect(Object.entries(es).filter(([en, sp]) => holes(en) !== holes(sp))).toEqual([]);
});

// protects=text kept in tables (kit, emergency steps, hazard steps and their official pages) is Spanish too, whatever the household; fails_when=an item, step or Ready.gov link is added without Spanish; no_claim=the steps still match ready.gov/es today
test('es: kit, emergency and hazard tables are fully translated', async () => {
  await setLang('es', es);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const risks = ['earthquake', 'inland_flood', 'heat_wave', 'wildfire', 'hurricane', 'tornado', 'ice_storm'].map((type) => ({ type, rating: 'Very High' }));
  const none = { adults: 1, seniors: 0, children: 0, infants: 0, dogs: 0, cats: 0, medication: false, mobility: false };
  const all = { adults: 2, seniors: 1, children: 1, infants: 1, dogs: 1, cats: 1, medication: true, mobility: true };
  const kits = [none, { ...none, dogs: 1 }, all].flatMap((h) => [buildKit(h, []), buildKit(h, risks)]);
  expect(kits[5].find((i) => i.id === 'water')).toMatchObject({ label: 'Agua', qty: '24 galones' });
  for (const e of EMERGENCIES) [e.label, e.page, e.url, ...e.steps].forEach((s) => t(s));
  for (const a of Object.values(HAZARD_ADVICE)) [a.page, a.url, ...a.steps].forEach((s) => t(s));
  expect(warn.mock.calls).toEqual([]);
  warn.mockRestore();
  expect(t(EMERGENCIES[0].url)).toMatch(/^https:\/\/www\.ready\.gov\/es\//);
});

// protects=the chosen language is remembered, values and styled pieces land in the sentence, and unknown source text shows as it came; fails_when=the choice is lost on reload, a {value} shows raw, or an unlisted warning name goes blank; no_claim=the menu button
test('i18n: remembers the choice, fills values, passes unknown names through', async () => {
  expect(t('{n} of {total} ready', { n: 1, total: 9 })).toBe('1 of 9 ready');
  await setLang('en', es);
  await chooseLang('es');
  expect([getLang(), await load('lang')]).toEqual(['es', 'es']);
  expect(t('{n} of {total} ready', { n: 1, total: 9 })).toBe('1 de 9 listos');
  expect([known('Tornado Warning'), known('Locust Warning')]).toEqual(['Aviso de tornado', 'Locust Warning']);
  await render(<Text>{rich('Store {amount} for your household (3 days).', { amount: <Text>6 galones</Text> })}</Text>);
  expect(screen.getByText('Guarde 6 galones para su hogar (3 días).')).toBeTruthy();
});
