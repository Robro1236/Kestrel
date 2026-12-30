// lookup?kind=area: country, county and FEMA NRI hazard ratings for a point.
import { arcgis, atPoint, type County, countyAt, fccCounty, type Fetch, getJson, nri } from './county.ts';

// Hazard names must match what buildKit (src/kit/rules.ts) checks for.
export const HAZARD_FIELDS: Record<string, string> = {
  earthquake: 'ERQK_RISKR',
  inland_flood: 'IFLD_RISKR',
  coastal_flood: 'CFLD_RISKR',
  heat_wave: 'HWAV_RISKR',
  wildfire: 'WFIR_RISKR',
  hurricane: 'HRCN_RISKR',
  tornado: 'TRND_RISKR',
  winter_weather: 'WNTW_RISKR',
  cold_wave: 'CWAV_RISKR',
  ice_storm: 'ISTM_RISKR',
  drought: 'DRGT_RISKR',
};

// Esri's public world country outlines.
const COUNTRIES_URL =
  'https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Countries_(Generalized)/FeatureServer/0/query';
// Identify ourselves to the free OpenStreetMap-based services.
const USER_AGENT = 'Kestrel/1.0 (Rotary hackathon emergency-kit app)';

const TERRITORIES = new Set(['PR', 'GU', 'VI', 'AS', 'MP']);
const NRI_FIELDS = ['NRI_VER', ...Object.values(HAZARD_FIELDS)];

const abroad = (cc: unknown) => ({
  country_code: typeof cc === 'string' ? cc.toUpperCase() : null,
  in_us: false,
  county: null,
  state: null,
  county_fips: null,
  hazards: [],
});

const inCounty = (c: County, attrs: Record<string, unknown>) => ({
  // Territories have their own rows in src/data/jmp.json, so the water section needs their own code.
  country_code: c.state && TERRITORIES.has(c.state) ? c.state : 'US',
  in_us: true,
  county: c.name,
  state: c.state,
  county_fips: c.fips,
  nri_version: attrs.NRI_VER ?? null,
  hazards: Object.entries(HAZARD_FIELDS)
    .filter(([, field]) => typeof attrs[field] === 'string')
    .map(([type, field]) => ({ type, rating: attrs[field] as string })),
});

export async function fetchArea(lat: number, lon: number, f: Fetch = fetch) {
  const county = await countyAt(lat, lon, f, NRI_FIELDS);
  if (county) return inCounty(county, county.attrs);

  // Outside the US, or just off its coast. The outlines settle most foreign points without the slow FCC.
  const country = await arcgis(f, 'Country outlines', COUNTRIES_URL, { ...atPoint(lat, lon), outFields: 'ISO,AFF_ISO' }).catch((e) => {
    console.error('Country outlines failed, asking the FCC', e);
    return null;
  });
  if (country && country.AFF_ISO !== 'US') return abroad(country.ISO);

  const coastal = await fccCounty(lat, lon, f);
  if (coastal) return inCounty(coastal, (await nri(f, { where: `STCOFIPS='${coastal.fips}'` }, NRI_FIELDS)) ?? {});

  // Small islands the outlines leave out, and open ocean: Photon (OpenStreetMap data) knows the nearest country.
  const photon = await getJson(f, `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&radius=100`, { 'User-Agent': USER_AGENT });
  return abroad(photon.features?.[0]?.properties?.countrycode);
}
