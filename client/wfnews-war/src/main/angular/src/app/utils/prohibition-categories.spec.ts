import {
  ACTIVE_BANS_TYPENAME,
  MUNICIPALITIES_TYPENAME,
} from './ban-municipalities-filter';
import {
  BANS_MUNICIPALITIES_VECTOR_STYLE,
  clearBanMunicipalitiesCache,
  compactSld,
  getBanMunicipalitiesFeatureCollection,
  loadBanMunicipalities,
  parseProhibitionCategories,
  prohibitionCategoryCqlFilter,
  prohibitionMunicipalitiesPreviewLayer,
  syncBanMunicipalitiesLayer,
} from './prohibition-categories';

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

describe('prohibition-categories', () => {
  describe('parseProhibitionCategories', () => {
    it('parses all three categories from comma-separated CATEGORY values', () => {
      expect(parseProhibitionCategories('Category 1,2,3')).toEqual({
        isCat1: true,
        isCat2: true,
        isCat3: true,
      });
    });

    it('parses subsets of categories', () => {
      expect(parseProhibitionCategories('Category 2,3')).toEqual({
        isCat1: false,
        isCat2: true,
        isCat3: true,
      });
      expect(parseProhibitionCategories('Category 1')).toEqual({
        isCat1: true,
        isCat2: false,
        isCat3: false,
      });
      expect(parseProhibitionCategories('Category 2')).toEqual({
        isCat1: false,
        isCat2: true,
        isCat3: false,
      });
      expect(parseProhibitionCategories('Category 3')).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: true,
      });
    });

    it('handles extra or missing whitespace around Category and commas', () => {
      expect(parseProhibitionCategories('Category 1, 2, 3')).toEqual({
        isCat1: true,
        isCat2: true,
        isCat3: true,
      });
      expect(parseProhibitionCategories('Category1,2')).toEqual({
        isCat1: true,
        isCat2: true,
        isCat3: false,
      });
    });

    it('ignores category numbers other than 1, 2, and 3', () => {
      expect(parseProhibitionCategories('Category 1,2,3,4,5')).toEqual({
        isCat1: true,
        isCat2: true,
        isCat3: true,
      });
      expect(parseProhibitionCategories('Category 4')).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
      expect(parseProhibitionCategories('Category 4,5')).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
      expect(parseProhibitionCategories('Category 10,12')).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
    });

    it('returns all false for empty or missing input', () => {
      expect(parseProhibitionCategories(null)).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
      expect(parseProhibitionCategories(undefined)).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
      expect(parseProhibitionCategories('')).toEqual({
        isCat1: false,
        isCat2: false,
        isCat3: false,
      });
    });
  });

  describe('prohibitionCategoryCqlFilter', () => {
    it('builds the expected CQL filters for categories 1, 2, and 3', () => {
      expect(prohibitionCategoryCqlFilter(1)).toBe(
        "strMatches(CATEGORY, '.*(^|[^0-9])1([^0-9]|$).*') = true",
      );
      expect(prohibitionCategoryCqlFilter(2)).toBe(
        "strMatches(CATEGORY, '.*(^|[^0-9])2([^0-9]|$).*') = true",
      );
      expect(prohibitionCategoryCqlFilter(3)).toBe(
        "strMatches(CATEGORY, '.*(^|[^0-9])3([^0-9]|$).*') = true",
      );
    });

    it('matches exact category numbers and rejects multi-digit or other category numbers', () => {
      const extractRegex = (cat: 1 | 2 | 3) => {
        const cql = prohibitionCategoryCqlFilter(cat);
        const match = cql.match(/strMatches\(CATEGORY, '([^']+)'\)/);
        return new RegExp(`^(?:${match[1]})$`);
      };

      const re1 = extractRegex(1);
      const re2 = extractRegex(2);
      const re3 = extractRegex(3);

      expect(re1.test('Category 1,2,3')).toBe(true);
      expect(re1.test('Category 1,2,3,4,5')).toBe(true);
      expect(re1.test('Category 2,3')).toBe(false);
      expect(re1.test('Category 4,5')).toBe(false);
      expect(re1.test('Category 12')).toBe(false);

      expect(re2.test('Category 2,3')).toBe(true);
      expect(re2.test('Category 12')).toBe(false);

      expect(re3.test('Category 1,2,3')).toBe(true);
      expect(re3.test('Category 2,3')).toBe(true);
      expect(re3.test('Category 4,5')).toBe(false);
      expect(re3.test('Category 13')).toBe(false);
    });
  });

  describe('compactSld', () => {
    it('collapses newlines and inter-tag whitespace into a single line', () => {
      const raw =
        '<StyledLayerDescriptor version="1.0.0">\r\n\t<NamedLayer>\n\t\t<Name>test layer</Name>\n\t</NamedLayer>\r\n</StyledLayerDescriptor>\n';
      expect(compactSld(raw)).toBe(
        '<StyledLayerDescriptor version="1.0.0"><NamedLayer><Name>test layer</Name></NamedLayer></StyledLayerDescriptor>',
      );
    });
  });

  describe('prohibitionMunicipalitiesPreviewLayer and spatial ban filtering', () => {
    const KELOWNA_MUNI = {
      type: 'Feature',
      id: 'muni-kelowna',
      properties: { ADMIN_AREA_NAME: 'City of Kelowna' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-119.52, 49.86],
            [-119.42, 49.86],
            [-119.42, 49.94],
            [-119.52, 49.94],
            [-119.52, 49.86],
          ],
        ],
      },
    };
    const KAMLOOPS_MUNI = {
      type: 'Feature',
      id: 'muni-kamloops',
      properties: { ADMIN_AREA_NAME: 'City of Kamloops' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-120.4, 50.65],
            [-120.3, 50.65],
            [-120.3, 50.75],
            [-120.4, 50.75],
            [-120.4, 50.65],
          ],
        ],
      },
    };

    function mockWfsFetch(banFeatures: any[], muniFeatures: any[] = [KELOWNA_MUNI, KAMLOOPS_MUNI]) {
      return spyOn(window, 'fetch').and.callFake((url: RequestInfo | URL) => {
        const text = String(url);
        const features = text.includes(encodeURIComponent(ACTIVE_BANS_TYPENAME))
          ? banFeatures
          : text.includes(encodeURIComponent(MUNICIPALITIES_TYPENAME))
          ? muniFeatures
          : [];
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ features }),
        }) as any;
      });
    }

    beforeEach(() => {
      clearBanMunicipalitiesCache();
    });

    afterEach(() => {
      clearBanMunicipalitiesCache();
    });

    it('returns an empty non-queryable vector overlay synchronously from prohibitionMunicipalitiesPreviewLayer', () => {
      const layer = prohibitionMunicipalitiesPreviewLayer();

      expect(layer.type).toBe('vector');
      expect(layer.id).toBe('bans-and-prohibitions-municipalities');
      expect(layer.title).toBe('Municipalities');
      expect(layer.style).toEqual(BANS_MUNICIPALITIES_VECTOR_STYLE);
      expect(layer.isQueryable).toBe(false);
      expect(layer.isVisible).toBe(true);
      expect(layer.data).toEqual({ type: 'FeatureCollection', features: [] });
    });

    it('filters municipalities on device via getBanMunicipalitiesFeatureCollection and returns null when none match', async () => {
      mockWfsFetch([
        {
          properties: { CATEGORY: 'Category 1' },
          geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
        },
        {
          properties: { CATEGORY: 'Category 4' },
          geometry: { type: 'Polygon', coordinates: [KAMLOOPS_RING] },
        },
      ]);

      expect(
        await getBanMunicipalitiesFeatureCollection('https://openmaps.example/wms', {
          isCat1: false,
          isCat2: true,
          isCat3: false,
        }),
      ).toBeNull();

      const fc = await getBanMunicipalitiesFeatureCollection('https://openmaps.example/wms');
      expect(fc.type).toBe('FeatureCollection');
      expect(fc.features.map((f: any) => f.properties.ADMIN_AREA_NAME)).toEqual([
        'City of Kelowna',
      ]);
    });

    it('loads resolved FeatureCollection in loadBanMunicipalities and ignores null or rejected promises', async () => {
      const load = jasmine.createSpy('load');
      const smk = {
        $viewer: {
          layerId: { 'bans-and-prohibitions-municipalities': { load } },
        },
      };

      const fc = { type: 'FeatureCollection' as const, features: [KELOWNA_MUNI as any] };
      loadBanMunicipalities(smk, Promise.resolve(fc));
      await new Promise((r) => setTimeout(r));
      expect(load).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledWith(fc);

      loadBanMunicipalities(smk, Promise.resolve(null));
      loadBanMunicipalities(smk, null);
      loadBanMunicipalities(smk, Promise.reject(new Error('boom')));
      await new Promise((r) => setTimeout(r));
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('syncs vector data and visibility on the main map when ban categories toggle', async () => {
      mockWfsFetch([
        {
          properties: { CATEGORY: 'Category 2' },
          geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
        },
      ]);

      const visible: Record<string, boolean> = {};
      let onVisibilityChanged: (() => void) | undefined;
      const setItemVisible = jasmine
        .createSpy('setItemVisible')
        .and.callFake((id: string, value: boolean) => {
          visible[id] = value;
        });
      const muniLayer = {
        config: { serviceUrl: 'https://openmaps.test/wms' },
        load: jasmine.createSpy('load'),
        clear: jasmine.createSpy('clear'),
      };
      const deadViewerLayer: Record<string, boolean> = {
        'bans-and-prohibitions-municipalities': true,
      };
      const smk = {
        $viewer: {
          changedLayerVisibility: (cb: () => void) => {
            onVisibilityChanged = cb;
          },
          deadViewerLayer,
          layerId: { 'bans-and-prohibitions-municipalities': muniLayer },
          displayContext: {
            layers: {
              isItemVisible: (id: string) => Boolean(visible[id]),
              setItemVisible,
            },
          },
        },
      };

      syncBanMunicipalitiesLayer(smk);

      visible['bans-and-prohibitions-cat2'] = true;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));

      expect(muniLayer.load).toHaveBeenCalledTimes(1);
      const loadedFc = muniLayer.load.calls.mostRecent().args[0];
      expect(loadedFc.type).toBe('FeatureCollection');
      expect(loadedFc.features.map((f: any) => f.properties.ADMIN_AREA_NAME)).toEqual([
        'City of Kelowna',
      ]);
      expect('bans-and-prohibitions-municipalities' in deadViewerLayer).toBe(false);
      expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', true);

      // Firing again with unchanged categories clears any stale tombstone and does not reload
      deadViewerLayer['bans-and-prohibitions-municipalities'] = true;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect('bans-and-prohibitions-municipalities' in deadViewerLayer).toBe(false);
      expect(muniLayer.load).toHaveBeenCalledTimes(1);

      visible['bans-and-prohibitions-cat2'] = false;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect(muniLayer.clear).toHaveBeenCalledTimes(1);
      expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', false);
    });
  });
});
