import * as turf from '@turf/turf';
import {
  BANS_GEOMETRY_PRECISION,
  BANS_MAX_ALLOWABLE_OFFSET,
  clearBanMunicipalitiesCache,
  fetchActiveBanFeatures,
  fetchAgolBansFeatureCollection,
  fetchMunicipalityFeatures,
  MUNICIPALITIES_TYPENAME,
  MunicipalityFeature,
  selectBanMunicipalities,
} from './ban-municipalities-filter';
import { clearServerDataCaches } from './server-data-cache';

const KELOWNA_BAN_RING = [
  [-119.6, 49.8],
  [-119.3, 49.8],
  [-119.3, 50.0],
  [-119.6, 50.0],
  [-119.6, 49.8],
];

const KAMLOOPS_BAN_RING = [
  [-120.5, 50.6],
  [-120.2, 50.6],
  [-120.2, 50.8],
  [-120.5, 50.8],
  [-120.5, 50.6],
];

function boxFeature(
  name: string,
  minLon: number,
  minLat: number,
  maxLon: number,
  maxLat: number,
  id?: string,
): MunicipalityFeature {
  return {
    type: 'Feature',
    ...(id ? { id } : {}),
    properties: { ADMIN_AREA_NAME: name },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [minLon, minLat],
          [maxLon, minLat],
          [maxLon, maxLat],
          [minLon, maxLat],
          [minLon, minLat],
        ],
      ],
    },
  };
}

function denseRing(
  centerLon: number,
  centerLat: number,
  radiusDeg: number,
  segments = 240,
): number[][] {
  const ring: number[][] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (2 * Math.PI * i) / segments;
    ring.push([
      centerLon + radiusDeg * Math.cos(angle),
      centerLat + radiusDeg * Math.sin(angle),
    ]);
  }
  ring.push([...ring[0]]);
  return ring;
}

describe('ban-municipalities-filter', () => {
  beforeEach(() => {
    clearBanMunicipalitiesCache();
  });

  afterEach(() => {
    clearBanMunicipalitiesCache();
  });

  describe('selectBanMunicipalities', () => {
    it('returns empty array when municipalities, bans, or polygon geometries are missing', () => {
      const muni = boxFeature('City of Kelowna', -119.52, 49.86, -119.42, 49.94);
      expect(selectBanMunicipalities([], [{ type: 'Polygon', coordinates: [KELOWNA_BAN_RING] }])).toEqual([]);
      expect(selectBanMunicipalities([muni], [])).toEqual([]);
      expect(
        selectBanMunicipalities([muni], [{ type: 'Point', coordinates: [-119.47, 49.9] }]),
      ).toEqual([]);
    });

    it('selects intersecting and within-10km municipalities while excluding distant ones', () => {
      const inside = boxFeature('City of Kelowna', -119.52, 49.86, -119.42, 49.94, 'm-1');
      // ~4.4 km north of 50.0 (within 10 km buffer)
      const nearby = boxFeature('District of Lake Country', -119.5, 50.04, -119.4, 50.08, 'm-2');
      // ~28 km north of 50.0 (outside 10 km buffer)
      const far = boxFeature('City of Vernon', -119.5, 50.25, -119.4, 50.3, 'm-3');

      const result = selectBanMunicipalities(
        [inside, nearby, far],
        [{ type: 'Polygon', coordinates: [KELOWNA_BAN_RING] }],
      );

      expect(result.map((f) => f.properties.ADMIN_AREA_NAME)).toEqual([
        'City of Kelowna',
        'District of Lake Country',
      ]);
      expect(result[0]).toBe(inside);
      expect(result[1]).toBe(nearby);
    });

    it('deduplicates municipalities matched by multiple or duplicate ban polygons', () => {
      const kelowna = boxFeature('City of Kelowna', -119.52, 49.86, -119.42, 49.94, 'm-1');
      const kamloops = boxFeature('City of Kamloops', -120.4, 50.65, -120.3, 50.75, 'm-2');
      const ban1 = { type: 'Polygon', coordinates: [KELOWNA_BAN_RING] };
      const ban2 = { type: 'Polygon', coordinates: [KELOWNA_BAN_RING] };
      const ban3 = { type: 'Polygon', coordinates: [KAMLOOPS_BAN_RING] };

      const result = selectBanMunicipalities([kelowna, kamloops], [ban1, ban2, ban3]);
      expect(result).toEqual([kelowna, kamloops]);
    });

    it('handles >200-vertex polygons accurately without simplifying returned municipality geometries', () => {
      const detailedMuni: MunicipalityFeature = {
        type: 'Feature',
        id: 'm-dense',
        properties: { ADMIN_AREA_NAME: 'City of Kelowna' },
        geometry: {
          type: 'Polygon',
          coordinates: [denseRing(-119.47, 49.9, 0.05, 240)],
        },
      };
      const denseBan = {
        type: 'Polygon',
        coordinates: [denseRing(-119.45, 49.9, 0.12, 240)],
      };

      const result = selectBanMunicipalities([detailedMuni], [denseBan]);
      expect(result.length).toBe(1);
      expect(result[0]).toBe(detailedMuni);
      expect(result[0].geometry.coordinates[0].length).toBe(241);
    });

    it('simplifies MultiPolygon parts individually even when one island ring is tiny', () => {
      const kelowna = boxFeature('City of Kelowna', -119.52, 49.86, -119.42, 49.94, 'm-1');
      const multiBan = {
        type: 'MultiPolygon',
        coordinates: [
          [denseRing(-119.45, 49.9, 0.12, 240)],
          [[[-122.0, 49.0], [-121.9999, 49.0], [-121.9999, 49.0001], [-122.0, 49.0]]],
        ],
      };

      const result = selectBanMunicipalities([kelowna], [multiBan]);
      expect(result).toEqual([kelowna]);
    });
  });

  describe('fetchActiveBanFeatures and fetchMunicipalityFeatures', () => {
    it('fetches polygon bans, caches the promise, and retries after failure', async () => {
      let calls = 0;
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() => {
        calls += 1;
        if (calls === 1) {
          return Promise.reject(new Error('network error'));
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                {
                  attributes: { CATEGORY: 'Category 1,2' },
                  geometry: { rings: [[...KELOWNA_BAN_RING].reverse()] },
                },
                {
                  attributes: { CATEGORY: 'Category 4' },
                  geometry: { x: -120, y: 50 },
                },
              ],
            }),
        }) as any;
      });

      expect(await fetchActiveBanFeatures('https://services6.test/Bans/FeatureServer/0/')).toBeNull();

      const first = await fetchActiveBanFeatures('https://services6.test/Bans/FeatureServer/0/');
      const second = await fetchActiveBanFeatures('https://services6.test/Bans/FeatureServer/0/');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const banUrl = fetchSpy.calls.argsFor(1)[0] as string;
      expect(banUrl.startsWith('https://services6.test/Bans/FeatureServer/0/query?')).toBe(true);
      expect(banUrl).not.toContain('//query');
      const parsed = new URL(banUrl);
      expect(parsed.searchParams.get('where')).toBe('1=1');
      expect(parsed.searchParams.get('outFields')).toBe('*');
      expect(parsed.searchParams.get('outSR')).toBe('4326');
      expect(parsed.searchParams.get('f')).toBe('json');
      expect(parsed.searchParams.get('maxAllowableOffset')).toBe(
        String(BANS_MAX_ALLOWABLE_OFFSET),
      );
      expect(parsed.searchParams.get('geometryPrecision')).toBe(
        String(BANS_GEOMETRY_PRECISION),
      );
      expect(parsed.searchParams.get('cacheHint')).toBe('true');
      expect(first.length).toBe(1);
      expect(first[0].category).toBe('Category 1,2');
      expect(second).toEqual(first);
    });

    it('shares one network fetch between fetchAgolBansFeatureCollection and fetchActiveBanFeatures until cleared', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  attributes: { CATEGORY: 'Category 2,3' },
                  geometry: { rings: [[...KELOWNA_BAN_RING].reverse()] },
                },
              ],
            }),
        }) as any,
      );

      const url = 'https://services6.test/Bans/FeatureServer/0/';
      const [fc, activeBans] = await Promise.all([
        fetchAgolBansFeatureCollection(url),
        fetchActiveBanFeatures(url),
      ]);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fc.features.length).toBe(1);
      expect(activeBans.length).toBe(1);
      expect(activeBans[0].category).toBe('Category 2,3');

      clearBanMunicipalitiesCache();
      await fetchAgolBansFeatureCollection(url);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('clears the bans on resume and keeps the municipal boundaries', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ features: [] }) }) as any,
      );
      const bansUrl = 'https://services6.test/Bans/FeatureServer/0/';
      const fetched = (part: string) =>
        fetchSpy.calls.allArgs().filter(([u]) => String(u).includes(part)).length;

      await fetchAgolBansFeatureCollection(bansUrl);
      await fetchMunicipalityFeatures('https://openmaps.test/wms');
      clearServerDataCaches();
      await fetchAgolBansFeatureCollection(bansUrl);
      await fetchMunicipalityFeatures('https://openmaps.test/wms');

      expect(fetched('/FeatureServer/0/query')).toBe(2);
      expect(fetched('openmaps.test')).toBe(1);
    });

    it('returns AGOL features formatted with Esri JSON and converts nested hole + island rings via @terraformer/arcgis', async () => {
      const cwOuter = [
        [-121.0, 50.0],
        [-121.0, 51.0],
        [-120.0, 51.0],
        [-120.0, 50.0],
        [-121.0, 50.0],
      ];
      const ccwHole = [
        [-120.8, 50.2],
        [-120.2, 50.2],
        [-120.2, 50.8],
        [-120.8, 50.8],
        [-120.8, 50.2],
      ];
      const cwIsland = [
        [-120.6, 50.4],
        [-120.6, 50.6],
        [-120.4, 50.6],
        [-120.4, 50.4],
        [-120.6, 50.4],
      ];

      spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                {
                  attributes: { OBJECTID: 1, CATEGORY: 'Category 2,3' },
                  geometry: { rings: [cwOuter, ccwHole, cwIsland] },
                },
              ],
            }),
        }) as any,
      );

      const fc = await fetchAgolBansFeatureCollection('https://services6.test/Bans/FeatureServer/0');
      expect(fc.features.length).toBe(1);
      const feat = fc.features[0];
      expect(feat.properties.OBJECTID).toBe(1);
      expect(feat.geometry.type).toBe('MultiPolygon');
      expect(feat.geometry.coordinates.length).toBe(2);
      expect(feat.geometry.coordinates[0].length).toBe(2);
      expect(feat.geometry.coordinates[1].length).toBe(1);

      expect(turf.booleanPointInPolygon([-120.9, 50.1], feat)).toBe(true);
      expect(turf.booleanPointInPolygon([-120.7, 50.3], feat)).toBe(false);
      expect(turf.booleanPointInPolygon([-120.5, 50.5], feat)).toBe(true);
    });

    it('returns null and does not cache when AGOL returns an HTTP 200 error payload', async () => {
      let calls = 0;
      spyOn(window, 'fetch').and.callFake(() => {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ error: { code: 400, message: 'Bad request' } }),
          }) as any;
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                {
                  attributes: { OBJECTID: 2, CATEGORY: 'Category 1' },
                  geometry: { rings: [[...KELOWNA_BAN_RING].reverse()] },
                },
              ],
            }),
        }) as any;
      });

      const url = 'https://services6.test/Bans/FeatureServer/0';
      expect(await fetchAgolBansFeatureCollection(url)).toBeNull();
      const retried = await fetchAgolBansFeatureCollection(url);
      expect(retried?.features.length).toBe(1);
      expect(calls).toBe(2);
    });

    it('fetches municipality polygons, caches the promise, and retries after failure', async () => {
      let calls = 0;
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() => {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve({ ok: false, status: 503 }) as any;
        }
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                boxFeature('City of Kelowna', -119.52, 49.86, -119.42, 49.94, 'abms-1'),
                {
                  type: 'Feature',
                  properties: { ADMIN_AREA_NAME: 'Invalid' },
                  geometry: { type: 'Point', coordinates: [-119.5, 49.9] },
                },
              ],
            }),
        }) as any;
      });

      expect(await fetchMunicipalityFeatures('https://openmaps.test/wms')).toBeNull();

      const first = await fetchMunicipalityFeatures('https://openmaps.test/wms');
      const second = await fetchMunicipalityFeatures('https://openmaps.test/wms');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const url = fetchSpy.calls.argsFor(1)[0] as string;
      expect(url).toContain(encodeURIComponent(MUNICIPALITIES_TYPENAME));
      expect(url).toContain('ADMIN_AREA_NAME');
      expect(first.length).toBe(1);
      expect(first[0].id).toBe('abms-1');
      expect(first[0].properties.ADMIN_AREA_NAME).toBe('City of Kelowna');
      expect(second).toEqual(first);
    });
  });
});
