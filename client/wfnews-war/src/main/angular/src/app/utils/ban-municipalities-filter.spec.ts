import {
  ACTIVE_BANS_TYPENAME,
  buildBanMunicipalitiesCqlFilter,
  clearActiveBanFeaturesCache,
  fetchActiveBanFeatures,
} from './ban-municipalities-filter';

const KELOWNA_RING = [
  [-119.6, 49.8],
  [-119.3, 49.8],
  [-119.3, 50.0],
  [-119.6, 50.0],
  [-119.6, 49.8],
];

const KAMLOOPS_RING = [
  [-120.5, 50.6],
  [-120.2, 50.6],
  [-120.2, 50.8],
  [-120.5, 50.8],
  [-120.5, 50.6],
];

describe('ban-municipalities-filter', () => {
  beforeEach(() => {
    clearActiveBanFeaturesCache();
  });

  afterEach(() => {
    clearActiveBanFeaturesCache();
  });

  describe('buildBanMunicipalitiesCqlFilter', () => {
    it('returns null when no valid polygon geometries exist', () => {
      expect(buildBanMunicipalitiesCqlFilter([])).toBeNull();
      expect(
        buildBanMunicipalitiesCqlFilter([{ type: 'Point', coordinates: [-120, 50] }]),
      ).toBeNull();
    });

    it('builds a WAF-safe POLYGON INTERSECTS predicate for one ban polygon', () => {
      const cql = buildBanMunicipalitiesCqlFilter([
        { type: 'Polygon', coordinates: [KELOWNA_RING] },
      ]);
      expect(cql).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(\([^)]+\)\)\)$/);
      expect(cql).not.toMatch(/\b(OR|AND)\b/i);
    });

    it('builds a WAF-safe MULTIPOLYGON INTERSECTS predicate for multiple bans and caps length', () => {
      const many = Array.from({ length: 40 }, (_, i) => {
        const lon = -130 + (i % 10) * 1.2;
        const lat = 49 + Math.floor(i / 10) * 1.5;
        return {
          type: 'Polygon',
          coordinates: [
            [
              [lon, lat],
              [lon + 0.5, lat],
              [lon + 0.5, lat + 0.5],
              [lon, lat + 0.5],
              [lon, lat],
            ],
          ],
        };
      });
      const cql = buildBanMunicipalitiesCqlFilter(many, { maxLength: 600 });
      expect(cql).not.toBeNull();
      expect(cql.length).toBeLessThanOrEqual(600);
      expect(cql).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;(POLYGON|MULTIPOLYGON)\(/);
      expect(cql).not.toMatch(/\b(OR|AND)\b/i);
    });

    it('produces the exact same filter when duplicate ban polygons are present', () => {
      const kelowna = { type: 'Polygon', coordinates: [KELOWNA_RING] };
      const kamloops = { type: 'Polygon', coordinates: [KAMLOOPS_RING] };
      expect(
        buildBanMunicipalitiesCqlFilter([kelowna, kamloops, kamloops]),
      ).toBe(buildBanMunicipalitiesCqlFilter([kelowna, kamloops]));
    });
  });

  describe('fetchActiveBanFeatures', () => {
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
                  properties: { CATEGORY: 'Category 1,2' },
                  geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
                },
                {
                  properties: { CATEGORY: 'Category 4' },
                  geometry: { type: 'Point', coordinates: [-120, 50] },
                },
              ],
            }),
        }) as any;
      });

      expect(await fetchActiveBanFeatures('https://openmaps.test/wms')).toBeNull();

      const first = await fetchActiveBanFeatures('https://openmaps.test/wms');
      const second = await fetchActiveBanFeatures('https://openmaps.test/wms');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(fetchSpy.calls.argsFor(1)[0]).toContain(
        encodeURIComponent(ACTIVE_BANS_TYPENAME),
      );
      expect(first.length).toBe(1);
      expect(first[0].category).toBe('Category 1,2');
      expect(second).toEqual(first);
    });
  });
});
