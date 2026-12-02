import {
  BANS_MUNICIPALITIES_SLD_PATH,
  clearActiveBanFeaturesCache,
  compactSld,
  getBanMunicipalitiesCqlFilter,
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
    beforeEach(() => {
      clearActiveBanFeaturesCache();
    });

    afterEach(() => {
      clearActiveBanFeaturesCache();
    });

    it('builds the non-queryable municipalities overlay with compacted SLD and CQL filter when active bans match', async () => {
      expect(BANS_MUNICIPALITIES_SLD_PATH).toBe(
        'assets/js/smk/bans-and-prohibitions-municipalities.sld',
      );
      spyOn(window, 'fetch').and.returnValue(
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                {
                  properties: { CATEGORY: 'Category 1' },
                  geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
                },
                {
                  properties: { CATEGORY: 'Category 4' },
                  geometry: { type: 'Polygon', coordinates: [KAMLOOPS_RING] },
                },
              ],
            }),
        }) as any,
      );

      expect(
        await getBanMunicipalitiesCqlFilter('https://openmaps.example/wms', {
          isCat1: false,
          isCat2: true,
          isCat3: false,
        }),
      ).toBeNull();

      const layer = (await prohibitionMunicipalitiesPreviewLayer(
        'https://openmaps.example/wms',
        '<StyledLayerDescriptor version="1.0.0">\n\t<NamedLayer />\n</StyledLayerDescriptor>',
      )) as any;

      expect(layer.type).toBe('wms');
      expect(layer.id).toBe('bans-and-prohibitions-municipalities');
      expect(layer.title).toBe('Municipalities');
      expect(layer.serviceUrl).toBe('https://openmaps.example/wms');
      expect(layer.layerName).toBe(
        'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP',
      );
      expect(layer.version).toBe('1.1.1');
      expect(layer.sld).toBe(
        '<StyledLayerDescriptor version="1.0.0"><NamedLayer /></StyledLayerDescriptor>',
      );
      expect(layer.isQueryable).toBe(false);
      expect(layer.isVisible).toBe(true);
      expect(layer.opacity).toBeUndefined();
      expect(layer.where).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(/);
    });

    it('returns null from prohibitionMunicipalitiesPreviewLayer when no active bans exist', async () => {
      spyOn(window, 'fetch').and.returnValue(
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ features: [] }),
        }) as any,
      );

      const layer = await prohibitionMunicipalitiesPreviewLayer(
        'https://openmaps.example/wms',
        '<StyledLayerDescriptor version="1.0.0" />',
      );
      expect(layer).toBeNull();
    });

    it('syncs cql_filter and visibility on the main map when ban categories toggle', async () => {
      spyOn(window, 'fetch').and.returnValue(
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              features: [
                {
                  properties: { CATEGORY: 'Category 2' },
                  geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
                },
              ],
            }),
        }) as any,
      );

      const visible: Record<string, boolean> = {};
      let onVisibilityChanged: (() => void) | undefined;
      const setItemVisible = jasmine
        .createSpy('setItemVisible')
        .and.callFake((id: string, value: boolean) => {
          visible[id] = value;
        });
      const muniLayer = {
        config: { serviceUrl: 'https://openmaps.test/wms', params: {} as Record<string, any> },
        setParams: jasmine.createSpy('setParams').and.callFake((p: Record<string, any>) => {
          muniLayer.config.params = { ...muniLayer.config.params, ...p };
        }),
      };
      const smk = {
        $viewer: {
          changedLayerVisibility: (cb: () => void) => {
            onVisibilityChanged = cb;
          },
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

      expect(muniLayer.setParams).toHaveBeenCalledTimes(1);
      expect(muniLayer.config.params.cql_filter).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(/);
      expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', true);

      visible['bans-and-prohibitions-cat2'] = false;
      onVisibilityChanged();
      await new Promise((r) => setTimeout(r));
      expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', false);
    });
  });
});
