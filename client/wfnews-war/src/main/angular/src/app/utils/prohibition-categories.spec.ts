import {
  BANS_GEOMETRY_PRECISION,
  BANS_MAX_ALLOWABLE_OFFSET,
  MUNICIPALITIES_TYPENAME,
} from './ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
  BANS_MUNICIPALITIES_VECTOR_STYLE,
  clearBanMunicipalitiesCache,
  getBanMunicipalitiesFeatureCollection,
  loadBanMunicipalities,
  parseProhibitionCategories,
  prohibitionCategoryPreviewLayer,
  prohibitionCategorySqlFilter,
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

  describe('prohibitionCategorySqlFilter', () => {
    function evalSqlFilter(where: string, category: string | null): boolean {
      if (category === null || category === undefined) {
        return false;
      }
      return where.split(' OR ').some((clause) => {
        const eqMatch = clause.match(/^CATEGORY = '([^']+)'$/);
        if (eqMatch) {
          return category === eqMatch[1];
        }
        const likeMatch = clause.match(/^(UPPER\()?CATEGORY\)? LIKE '([^']+)'$/);
        if (!likeMatch) {
          throw new Error(`Unexpected clause: ${clause}`);
        }
        const lhs = likeMatch[1] ? category.toUpperCase() : category;
        const regex = new RegExp(
          '^' + likeMatch[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$',
        );
        return regex.test(lhs);
      });
    }

    it('matches exact category numbers and rejects multi-digit or other category numbers', () => {
      const f1 = prohibitionCategorySqlFilter(1);
      const f2 = prohibitionCategorySqlFilter(2);
      const f3 = prohibitionCategorySqlFilter(3);

      expect(evalSqlFilter(f1, 'Category 1,2,3')).toBe(true);
      expect(evalSqlFilter(f1, 'Category 1, 2, 3')).toBe(true);
      expect(evalSqlFilter(f1, 'Category1,2')).toBe(true);
      expect(evalSqlFilter(f1, 'Category 1')).toBe(true);
      expect(evalSqlFilter(f1, '1')).toBe(true);
      expect(evalSqlFilter(f1, '1,2')).toBe(true);
      expect(evalSqlFilter(f1, 'Category 2,3')).toBe(false);
      expect(evalSqlFilter(f1, 'Category 4,5')).toBe(false);
      expect(evalSqlFilter(f1, 'Category 10,12')).toBe(false);
      expect(evalSqlFilter(f1, '12')).toBe(false);
      expect(evalSqlFilter(f1, '')).toBe(false);
      expect(evalSqlFilter(f1, null)).toBe(false);

      expect(evalSqlFilter(f2, 'Category 1, 2, 3')).toBe(true);
      expect(evalSqlFilter(f2, 'Category 2,3')).toBe(true);
      expect(evalSqlFilter(f2, 'Category1,2')).toBe(true);
      expect(evalSqlFilter(f2, 'Category 10,12')).toBe(false);
      expect(evalSqlFilter(f2, 'Category 13')).toBe(false);

      expect(evalSqlFilter(f3, 'Category 1,2,3')).toBe(true);
      expect(evalSqlFilter(f3, 'Category 2,3')).toBe(true);
      expect(evalSqlFilter(f3, 'Category 3')).toBe(true);
      expect(evalSqlFilter(f3, 'Category 4,5')).toBe(false);
      expect(evalSqlFilter(f3, 'Category 13')).toBe(false);
    });
  });

  describe('prohibitionCategoryPreviewLayer', () => {
    it('builds esri-feature preview layers with trimmed AGOL serviceUrl, SQL filter, and drawingInfo', () => {
      const cat1 = prohibitionCategoryPreviewLayer(1, 'https://agol.example/bans/FeatureServer/0/');
      const cat2 = prohibitionCategoryPreviewLayer(2, 'https://agol.example/bans/FeatureServer/0');
      const cat3 = prohibitionCategoryPreviewLayer(3, 'https://agol.example/bans/FeatureServer/0/');

      expect(cat1).toEqual({
        type: 'esri-feature',
        id: 'bans-cat1',
        title: 'bans-cat1',
        serviceUrl: 'https://agol.example/bans/FeatureServer/0',
        where: prohibitionCategorySqlFilter(1),
        drawingInfo: BANS_CAT1_DRAWING_INFO,
        sharedBansCategory: 1,
        maxAllowableOffset: BANS_MAX_ALLOWABLE_OFFSET,
        geometryPrecision: BANS_GEOMETRY_PRECISION,
        opacity: 0.5,
        isVisible: true,
      });
      expect(cat2.drawingInfo).toEqual(BANS_CAT2_DRAWING_INFO);
      expect(cat2.where).toBe(prohibitionCategorySqlFilter(2));
      expect(cat3.drawingInfo).toEqual(BANS_CAT3_DRAWING_INFO);
      expect(cat3.where).toBe(prohibitionCategorySqlFilter(3));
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

    function mockBanAndMuniFetch(banFeatures: any[], muniFeatures: any[] = [KELOWNA_MUNI, KAMLOOPS_MUNI]) {
      return spyOn(window, 'fetch').and.callFake((url: RequestInfo | URL) => {
        const text = String(url);
        const features = text.includes('/FeatureServer/0/query')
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
      mockBanAndMuniFetch([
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
        await getBanMunicipalitiesFeatureCollection(
          'https://openmaps.example/wms',
          'https://agol.example/bans/FeatureServer/0',
          {
            isCat1: false,
            isCat2: true,
            isCat3: false,
          },
        ),
      ).toBeNull();

      const fc = await getBanMunicipalitiesFeatureCollection(
        'https://openmaps.example/wms',
        'https://agol.example/bans/FeatureServer/0',
      );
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
      const fetchSpy = mockBanAndMuniFetch([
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
      const cat1Layer = {
        config: { serviceUrl: 'https://agol.test/bans/FeatureServer/0' },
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
          layerId: {
            'bans-and-prohibitions-municipalities': muniLayer,
            'bans-and-prohibitions-cat1': cat1Layer,
          },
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

      expect(fetchSpy.calls.allArgs().map((a) => String(a[0]))).toContain(
        jasmine.stringMatching(/^https:\/\/agol\.test\/bans\/FeatureServer\/0\/query\?/),
      );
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
      expect(fetchSpy.calls.allArgs().map((a) => String(a[0]))).toContain(
        jasmine.stringMatching(/^https:\/\/agol\.test\/bans\/FeatureServer\/0\/query\?/),
      );
      expect(muniLayer.load).toHaveBeenCalledTimes(1);

      visible['bans-and-prohibitions-cat2'] = false;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect(muniLayer.clear).toHaveBeenCalledTimes(1);
      expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', false);
    });

    it('coalesces synchronous visibility events into one sync and memoizes filtered municipality results across toggles', async () => {
      const fetchSpy = mockBanAndMuniFetch([
        {
          properties: { CATEGORY: 'Category 1,2,3' },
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
      const smk = {
        $viewer: {
          changedLayerVisibility: (cb: () => void) => {
            onVisibilityChanged = cb;
          },
          deadViewerLayer: {},
          layerId: {
            'bans-and-prohibitions-municipalities': muniLayer,
            'bans-and-prohibitions-cat1': {
              config: { serviceUrl: 'https://agol.test/bans/FeatureServer/0' },
            },
          },
          displayContext: {
            layers: {
              isItemVisible: (id: string) => Boolean(visible[id]),
              setItemVisible,
            },
          },
        },
      };

      syncBanMunicipalitiesLayer(smk);

      // Simulate a batch visibility update firing changedLayerVisibility synchronously multiple times.
      visible['bans-and-prohibitions-cat1'] = true;
      onVisibilityChanged();
      visible['bans-and-prohibitions-cat2'] = true;
      onVisibilityChanged();
      visible['bans-and-prohibitions-cat3'] = true;
      onVisibilityChanged();
      onVisibilityChanged();

      await new Promise((r) => setTimeout(r));
      expect(muniLayer.load).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledTimes(2); // 1 bans + 1 municipalities

      // Toggle off then back on: reuses memoized FeatureCollection promise without recomputing or refetching.
      visible['bans-and-prohibitions-cat1'] = false;
      visible['bans-and-prohibitions-cat2'] = false;
      visible['bans-and-prohibitions-cat3'] = false;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect(muniLayer.clear).toHaveBeenCalledTimes(1);

      const firstPromise = getBanMunicipalitiesFeatureCollection(
        'https://openmaps.test/wms',
        'https://agol.test/bans/FeatureServer/0',
        { isCat1: true, isCat2: true, isCat3: true },
      );
      const secondPromise = getBanMunicipalitiesFeatureCollection(
        'https://openmaps.test/wms',
        'https://agol.test/bans/FeatureServer/0',
        { isCat1: true, isCat2: true, isCat3: true },
      );
      expect(secondPromise).toBe(firstPromise);

      visible['bans-and-prohibitions-cat1'] = true;
      visible['bans-and-prohibitions-cat2'] = true;
      visible['bans-and-prohibitions-cat3'] = true;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect(muniLayer.load).toHaveBeenCalledTimes(2);
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      clearBanMunicipalitiesCache();
      const afterClearPromise = getBanMunicipalitiesFeatureCollection(
        'https://openmaps.test/wms',
        'https://agol.test/bans/FeatureServer/0',
        { isCat1: true, isCat2: true, isCat3: true },
      );
      expect(afterClearPromise).not.toBe(firstPromise);
      await afterClearPromise;
    });
  });
});
