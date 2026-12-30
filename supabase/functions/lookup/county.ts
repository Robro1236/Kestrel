// Which US county a point is in, for area.ts and places.ts.
// FEMA's county map answers in ~0.3 s. The FCC took 9-11 s from Supabase in Dec 2026, so it is only asked where FEMA's map falls short.

const NRI_URL =
  'https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/National_Risk_Index_Counties/FeatureServer/0/query';

export type Fetch = typeof fetch;
export type County = { fips: string; name: string | null; state: string | null };

export async function getJson(f: Fetch, url: string, headers?: Record<string, string>, timeoutMs = 10_000) {
  const res = await f(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}`);
  return res.json();
}

// ArcGIS query parameters for "the shape this point is in".
export const atPoint = (lat: number, lon: number) => ({
  geometry: `${lon},${lat}`,
  geometryType: 'esriGeometryPoint',
  inSR: '4326',
  spatialRel: 'esriSpatialRelIntersects',
});

// Attributes of the first match, or null when nothing matches.
export async function arcgis(f: Fetch, label: string, url: string, query: Record<string, string>): Promise<Record<string, unknown> | null> {
  const body = await getJson(f, `${url}?${new URLSearchParams({ ...query, returnGeometry: 'false', f: 'json' })}`);
  // ArcGIS reports a bad query as HTTP 200 with an error body.
  if (body.error || !Array.isArray(body.features)) throw new Error(`${label} error: ${JSON.stringify(body.error ?? 'no features')}`);
  return body.features[0]?.attributes ?? null;
}

export const nri = (f: Fetch, query: Record<string, string>, fields: string[]) =>
  arcgis(f, 'FEMA NRI', NRI_URL, { ...query, outFields: ['STCOFIPS', 'COUNTY', 'COUNTYTYPE', 'STATEABBRV', ...fields].join(',') });

// The FCC's county lines reach into coastal water, so it also places piers and beaches.
export async function fccCounty(lat: number, lon: number, f: Fetch): Promise<County | null> {
  const c = (await getJson(f, `https://geo.fcc.gov/api/census/area?lat=${lat}&lon=${lon}&format=json`, {}, 20_000)).results?.[0];
  if (typeof c?.county_fips !== 'string' || !/^\d{5}$/.test(c.county_fips)) return null;
  // FCC sends this placeholder for GU, VI, AS and MP.
  return { fips: c.county_fips, name: c.county_name === 'data unavailable' ? null : (c.county_name ?? null), state: c.state_code ?? null };
}

// The county whose land the point is on, with any extra NRI fields asked for. null offshore and outside the US.
export async function countyAt(lat: number, lon: number, f: Fetch, fields: string[] = []): Promise<(County & { attrs: Record<string, unknown> }) | null> {
  const attrs = await nri(f, atPoint(lat, lon), fields);
  if (!attrs) return null;
  if (attrs.STATEABBRV === 'CT') {
    // NRI uses Connecticut's new planning regions; FEMA's disaster history is filed under the old counties, which the FCC still gives.
    const old = await fccCounty(lat, lon, f);
    if (!old) throw new Error('FCC has no county for a point in Connecticut');
    return { ...old, attrs };
  }
  const [name, type] = [String(attrs.COUNTY), attrs.COUNTYTYPE];
  return {
    fips: String(attrs.STCOFIPS),
    name: typeof type === 'string' && !name.endsWith(` ${type}`) ? `${name} ${type}` : name, // "Carson City" is already whole
    state: String(attrs.STATEABBRV),
    attrs,
  };
}
