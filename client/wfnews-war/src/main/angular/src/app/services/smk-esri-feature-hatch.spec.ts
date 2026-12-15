import {
  BANS_GEOMETRY_PRECISION,
  BANS_MAX_ALLOWABLE_OFFSET,
  clearBanMunicipalitiesCache,
} from '@app/utils/ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
} from '@app/utils/prohibition-categories';
import {
  createHatchImageData,
  filterBansFeatureCollectionByCategory,
  getSimpleHatchSpec,
  registerEsriFeatureHatchPatterns,
} from './smk-esri-feature-hatch';

describe('smk-esri-feature-hatch', () => {
  describe('getSimpleHatchSpec', () => {
    it('extracts hatch spec for esriSFSBackwardDiagonal and esriSFSForwardDiagonal', () => {
      const backward = getSimpleHatchSpec({
        renderer: {
          type: 'simple',
          symbol: {
            type: 'esriSFS',
            style: 'esriSFSBackwardDiagonal',
            color: [183, 83, 1, 255],
            hatchSize: 16,
            hatchWidth: 2,
          },
        },
      });
      expect(backward).toEqual({
        style: 'esriSFSBackwardDiagonal',
        color: 'rgba(183,83,1,1)',
        size: 16,
        lineWidth: 2,
        patternId: 'smk-hatch-esriSFSBackwardDiagonal-183-83-1-255-16-2',
      });

      const forward = getSimpleHatchSpec({
        renderer: {
          type: 'simple',
          symbol: {
            type: 'esriSFS',
            style: 'esriSFSForwardDiagonal',
            color: [78, 78, 78, 255],
            hatchSize: 20,
            hatchWidth: 1,
          },
        },
      });
      expect(forward).toEqual({
        style: 'esriSFSForwardDiagonal',
        color: 'rgba(78,78,78,1)',
        size: 20,
        lineWidth: 1,
        patternId: 'smk-hatch-esriSFSForwardDiagonal-78-78-78-255-20-1',
      });
    });

    it('returns null for esriSFSSolid, uniqueValue renderers, or missing drawingInfo', () => {
      expect(getSimpleHatchSpec(null)).toBeNull();
      expect(getSimpleHatchSpec(undefined)).toBeNull();
      expect(
        getSimpleHatchSpec({
          renderer: {
            type: 'simple',
            symbol: {
              type: 'esriSFS',
              style: 'esriSFSSolid',
              color: [255, 255, 86, 153],
            },
          },
        }),
      ).toBeNull();
      expect(
        getSimpleHatchSpec({
          renderer: {
            type: 'uniqueValue',
            field1: 'ORDER_ALERT_STATUS',
            uniqueValueInfos: [],
          },
        }),
      ).toBeNull();
    });
  });

  describe('createHatchImageData', () => {
    it('renders non-empty RGBA pixel data at size * pixelRatio with stroked pixels', () => {
      const spec = getSimpleHatchSpec({
        renderer: {
          type: 'simple',
          symbol: {
            type: 'esriSFS',
            style: 'esriSFSBackwardDiagonal',
            color: [183, 83, 1, 255],
            hatchSize: 16,
            hatchWidth: 2,
          },
        },
      });
      const imageData = createHatchImageData(spec, 2);

      expect(imageData.width).toBe(32);
      expect(imageData.height).toBe(32);
      expect(imageData.data.length).toBe(32 * 32 * 4);

      let strokedPixels = 0;
      for (let i = 0; i < imageData.data.length; i += 4) {
        if (imageData.data[i + 3] > 0) {
          strokedPixels += 1;
          expect(imageData.data[i]).toBeGreaterThan(100);
        }
      }
      expect(strokedPixels).toBeGreaterThan(0);
    });
  });

  describe('registerEsriFeatureHatchPatterns', () => {
    function buildFakeSmk(initialLayers: any[]) {
      const originalCreate = jasmine
        .createSpy('create')
        .and.callFake(() =>
          Promise.resolve({
            esri: true,
            sourceId: '_smk_esri_ft_test',
            source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
            layers: initialLayers,
          }),
        );
      const map = {
        hasImage: jasmine.createSpy('hasImage').and.returnValue(false),
        addImage: jasmine.createSpy('addImage'),
      };
      const smk = {
        TYPE: {
          Layer: {
            'esri-feature': {
              maplibre: {
                create: originalCreate,
              },
            },
          },
        },
      };
      return { smk, originalCreate, map };
    }

    it('replaces fill-color with fill-pattern, registers image once, and preserves line/circle layers', async () => {
      const baseLayers = [
        {
          id: 'test_fill',
          type: 'fill',
          paint: { 'fill-color': 'rgba(183,83,1,1)', 'fill-opacity': 0.5 },
        },
        {
          id: 'test_line',
          type: 'line',
          paint: { 'line-color': 'rgba(0,0,0,1)', 'line-width': 2, 'line-opacity': 0.5 },
        },
        {
          id: 'test_circle',
          type: 'circle',
          paint: { 'circle-color': 'rgba(183,83,1,1)', 'circle-opacity': 0.5 },
        },
      ];
      const { smk, map } = buildFakeSmk(baseLayers);

      registerEsriFeatureHatchPatterns(smk);
      // Calling twice should be idempotent.
      registerEsriFeatureHatchPatterns(smk);

      const drawingInfo = {
        renderer: {
          type: 'simple',
          symbol: {
            type: 'esriSFS',
            style: 'esriSFSForwardDiagonal',
            color: [78, 78, 78, 255],
            hatchSize: 20,
            hatchWidth: 1,
          },
        },
      };

      const spec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call(
        { map },
        [{ config: { id: 'area-restrictions', drawingInfo } }],
      );

      expect(map.addImage).toHaveBeenCalledTimes(1);
      expect(map.addImage.calls.mostRecent().args[0]).toBe(
        'smk-hatch-esriSFSForwardDiagonal-78-78-78-255-20-1',
      );
      expect(map.addImage.calls.mostRecent().args[2]).toEqual({ pixelRatio: 2 });

      expect(spec.layers[0].paint['fill-color']).toBeUndefined();
      expect(spec.layers[0].paint['fill-pattern']).toBe(
        'smk-hatch-esriSFSForwardDiagonal-78-78-78-255-20-1',
      );
      expect(spec.layers[0].paint['fill-opacity']).toBe(0.5);
      expect(spec.layers[1].paint['line-color']).toBe('rgba(0,0,0,1)');
      expect(spec.layers[2].paint['circle-color']).toBe('rgba(183,83,1,1)');

      // _smk_onAdd skips duplicate registration when hasImage returns true, and registers if false.
      map.hasImage.and.returnValue(true);
      spec._smk_onAdd(map);
      expect(map.addImage).toHaveBeenCalledTimes(1);

      map.hasImage.and.returnValue(false);
      spec._smk_onAdd(map);
      expect(map.addImage).toHaveBeenCalledTimes(2);
    });

    it('preserves previous _smk_onAdd and leaves non-hatched layers untouched', async () => {
      const prevOnAdd = jasmine.createSpy('prevOnAdd');
      const { smk, map } = buildFakeSmk([
        { id: 'solid_fill', type: 'fill', paint: { 'fill-color': 'rgba(255,255,86,0.6)', 'fill-opacity': 0.4 } },
      ]);
      smk.TYPE.Layer['esri-feature'].maplibre.create.and.callFake(() =>
        Promise.resolve({
          layers: [
            { id: 'solid_fill', type: 'fill', paint: { 'fill-color': 'rgba(255,255,86,0.6)', 'fill-opacity': 0.4 } },
          ],
          _smk_onAdd: prevOnAdd,
        }),
      );

      registerEsriFeatureHatchPatterns(smk);

      const solidSpec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call(
        { map },
        [
          {
            config: {
              id: 'bans-and-prohibitions-cat3',
              drawingInfo: {
                renderer: {
                  type: 'simple',
                  symbol: { type: 'esriSFS', style: 'esriSFSSolid', color: [255, 255, 86, 153] },
                },
              },
            },
          },
        ],
      );
      expect(map.addImage).not.toHaveBeenCalled();
      expect(solidSpec.layers[0].paint['fill-color']).toBe('rgba(255,255,86,0.6)');
      expect(solidSpec.layers[0].paint['fill-pattern']).toBeUndefined();
      solidSpec._smk_onAdd(map);
      expect(prevOnAdd).toHaveBeenCalledWith(map);

      const hatchedSpec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call(
        { map },
        [
          {
            config: {
              id: 'bans-and-prohibitions-cat1',
              drawingInfo: {
                renderer: {
                  type: 'simple',
                  symbol: {
                    type: 'esriSFS',
                    style: 'esriSFSBackwardDiagonal',
                    color: [183, 83, 1, 255],
                  },
                },
              },
            },
          },
        ],
      );
      hatchedSpec._smk_onAdd(map);
      expect(prevOnAdd).toHaveBeenCalledTimes(2);
    });
  });

  describe('shared bans fast path & local identify', () => {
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

    beforeEach(() => clearBanMunicipalitiesCache());
    afterEach(() => clearBanMunicipalitiesCache());

    it('filters shared GeoJSON features accurately by category', () => {
      const fc = {
        type: 'FeatureCollection' as const,
        features: [
          { type: 'Feature', properties: { PROT_BAP_SYSID: 1, CATEGORY: 'Category 1,2,3' }, geometry: null },
          { type: 'Feature', properties: { PROT_BAP_SYSID: 2, CATEGORY: 'Category 2,3' }, geometry: null },
          { type: 'Feature', properties: { PROT_BAP_SYSID: 3, CATEGORY: 'Category 3' }, geometry: null },
        ],
      };
      expect(filterBansFeatureCollectionByCategory(fc, 1).features.map((f) => f.properties.PROT_BAP_SYSID)).toEqual([1]);
      expect(filterBansFeatureCollectionByCategory(fc, 2).features.map((f) => f.properties.PROT_BAP_SYSID)).toEqual([1, 2]);
      expect(filterBansFeatureCollectionByCategory(fc, 3).features.map((f) => f.properties.PROT_BAP_SYSID)).toEqual([1, 2, 3]);
    });

    it('shares one generalized AGOL fetch across cat1, cat2, and cat3, applies hatch/solid styles, and skips originalCreate', async () => {
      const fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              type: 'FeatureCollection',
              features: [
                {
                  attributes: { PROT_BAP_SYSID: 1, CATEGORY: 'Category 1,2' },
                  geometry: { rings: [[...KELOWNA_RING].reverse()] },
                },
                {
                  attributes: { PROT_BAP_SYSID: 2, CATEGORY: 'Category 3' },
                  geometry: { rings: [[...KAMLOOPS_RING].reverse()] },
                },
              ],
            }),
        }) as any,
      );

      const originalCreate = jasmine.createSpy('originalCreate');
      const map = {
        hasImage: jasmine.createSpy('hasImage').and.returnValue(false),
        addImage: jasmine.createSpy('addImage'),
      };
      const smk: any = {
        TYPE: {
          Layer: {
            'esri-feature': {
              prototype: { getFeaturesInArea: jasmine.createSpy('getFeaturesInArea') },
              maplibre: { create: originalCreate },
            },
          },
        },
      };

      registerEsriFeatureHatchPatterns(smk);

      const serviceUrl = 'https://agol.example/Bans/FeatureServer/0';
      const [spec1, spec2, spec3] = await Promise.all([
        smk.TYPE.Layer['esri-feature'].maplibre.create.call(
          { map },
          [{ config: { id: 'bans-and-prohibitions-cat1', serviceUrl, sharedBansCategory: 1, drawingInfo: BANS_CAT1_DRAWING_INFO, opacity: 0.5, attribution: 'DataBC' } }],
        ),
        smk.TYPE.Layer['esri-feature'].maplibre.create.call(
          { map },
          [{ config: { id: 'bans-and-prohibitions-cat2', serviceUrl, sharedBansCategory: 2, drawingInfo: BANS_CAT2_DRAWING_INFO, opacity: 0.5, attribution: 'DataBC' } }],
        ),
        smk.TYPE.Layer['esri-feature'].maplibre.create.call(
          { map },
          [{ config: { id: 'bans-and-prohibitions-cat3', serviceUrl, sharedBansCategory: 3, drawingInfo: BANS_CAT3_DRAWING_INFO, opacity: 0.4, attribution: 'DataBC' } }],
        ),
      ]);

      expect(originalCreate).not.toHaveBeenCalled();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const reqUrl = new URL(String(fetchSpy.calls.mostRecent().args[0]));
      expect(reqUrl.searchParams.get('f')).toBe('json');
      expect(reqUrl.searchParams.get('maxAllowableOffset')).toBe(String(BANS_MAX_ALLOWABLE_OFFSET));
      expect(reqUrl.searchParams.get('geometryPrecision')).toBe(String(BANS_GEOMETRY_PRECISION));
      expect(reqUrl.searchParams.get('cacheHint')).toBe('true');

      expect(spec1.source.data.features.map((f: any) => f.properties.PROT_BAP_SYSID)).toEqual([1]);
      expect(spec2.source.data.features.map((f: any) => f.properties.PROT_BAP_SYSID)).toEqual([1]);
      expect(spec3.source.data.features.map((f: any) => f.properties.PROT_BAP_SYSID)).toEqual([2]);

      expect(spec1.layers[0].paint['fill-pattern']).toContain('esriSFSBackwardDiagonal');
      expect(spec2.layers[0].paint['fill-pattern']).toContain('esriSFSForwardDiagonal');
      expect(spec3.layers[0].paint['fill-pattern']).toBeUndefined();
      expect(spec3.layers[0].paint['fill-color']).toBe('rgba(255,255,86,0.6)');
      expect(spec3.layers[0].paint['fill-opacity']).toBe(0.4);
    });

    it('lets the next toggle create a Ban layer again after its fetch fails', async () => {
      spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('network failure')));
      const smk: any = {
        TYPE: {
          Layer: {
            'esri-feature': {
              prototype: { getFeaturesInArea: jasmine.createSpy('getFeaturesInArea') },
              maplibre: { create: jasmine.createSpy('create') },
            },
          },
        },
      };
      registerEsriFeatureHatchPatterns(smk);
      const viewer = { map: {}, layerIdPromise: { 'bans-and-prohibitions-cat1': Promise.resolve() } as any };

      await smk.TYPE.Layer['esri-feature'].maplibre.create.call(viewer, [
        { id: 'bans-and-prohibitions-cat1', config: { id: 'bans-and-prohibitions-cat1', serviceUrl: 'https://agol.example/Bans/FeatureServer/0', sharedBansCategory: 1, drawingInfo: BANS_CAT1_DRAWING_INFO } },
      ]);

      expect(viewer.layerIdPromise['bans-and-prohibitions-cat1']).toBeNull();
    });

    it('returns empty layer spec without throwing when shared AGOL fetch fails', async () => {
      spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('network failure')));
      const smk: any = {
        TYPE: {
          Layer: {
            'esri-feature': {
              prototype: { getFeaturesInArea: jasmine.createSpy('getFeaturesInArea') },
              maplibre: { create: jasmine.createSpy('create') },
            },
          },
        },
      };
      registerEsriFeatureHatchPatterns(smk);

      const spec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call(
        { map: {} },
        [{ config: { id: 'bans-and-prohibitions-cat1', serviceUrl: 'https://agol.example/Bans/FeatureServer/0', sharedBansCategory: 1, drawingInfo: BANS_CAT1_DRAWING_INFO } }],
      );
      expect(spec.layers).toEqual([]);
      expect(spec.source.data.features).toEqual([]);
    });

    describe('Ban identify on the server', () => {
      const serviceUrl = 'https://agol.example/Bans/FeatureServer/0';
      const drawn = {
        type: 'Feature',
        properties: { OBJECTID: 99, CATEGORY: 'Category 2' },
        geometry: { type: 'Polygon', coordinates: [KELOWNA_RING] },
      };
      const option = { layer: { source: { data: { type: 'FeatureCollection', features: [drawn] } } } };
      const instance = { config: { sharedBansCategory: 2, serviceUrl, where: "CATEGORY LIKE '%2%'" } };
      // Outside the drawn shape, but inside the full shape on the server.
      const nearEdge = {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [[[-119.7, 49.85], [-119.65, 49.85], [-119.65, 49.9], [-119.7, 49.9], [-119.7, 49.85]]] },
      };
      const identify = (smk: any, area: any) =>
        smk.TYPE.Layer['esri-feature'].prototype.getFeaturesInArea.call(instance, area, {}, option);
      const patched = () => {
        const smk: any = {
          TYPE: { Layer: { 'esri-feature': { prototype: { getFeaturesInArea: jasmine.createSpy('orig') }, maplibre: { create: jasmine.createSpy('create') } } } },
        };
        registerEsriFeatureHatchPatterns(smk);
        return smk;
      };

      it('takes the hit from the server, which tests the full shapes, and asks for ids only', async () => {
        const fetchSpy = spyOn(window, 'fetch').and.returnValue(
          Promise.resolve({ ok: true, json: () => Promise.resolve({ objectIdFieldName: 'OBJECTID', objectIds: [99] }) }) as any,
        );

        const hits = await identify(patched(), nearEdge);

        expect(hits.map((f: any) => f.properties.OBJECTID)).toEqual([99]);
        expect(hits[0]).not.toBe(drawn);
        const url = new URL(String(fetchSpy.calls.mostRecent().args[0]));
        expect(url.searchParams.get('returnIdsOnly')).toBe('true');
        expect(url.searchParams.get('geometryType')).toBe('esriGeometryEnvelope');
        expect(url.searchParams.get('where')).toBe("CATEGORY LIKE '%2%'");
      });

      it('finds nothing when the server finds nothing', async () => {
        spyOn(window, 'fetch').and.returnValue(
          Promise.resolve({ ok: true, json: () => Promise.resolve({ objectIdFieldName: 'OBJECTID', objectIds: [] }) }) as any,
        );
        const failed = await identify(patched(), nearEdge).then(() => null, (e: any) => e.message);
        expect(failed).toBe('no features');
      });

      it('falls back to the drawn shapes when the server cannot answer', async () => {
        spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('offline')));
        const smk = patched();
        const inside = {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [[[-119.5, 49.85], [-119.45, 49.85], [-119.45, 49.9], [-119.5, 49.9], [-119.5, 49.85]]] },
        };

        expect((await identify(smk, inside)).length).toBe(1);
        expect(await identify(smk, nearEdge).then(() => null, (e: any) => e.message)).toBe('no features');
      });
    });

    it('delegates getFeaturesInArea for non-shared layers', async () => {
      const originalGetFeatures = jasmine
        .createSpy('originalGetFeaturesInArea')
        .and.returnValue(Promise.resolve([{ type: 'Feature', properties: { NAME: 'AR-1' } }]));
      const smk: any = {
        TYPE: {
          Layer: {
            'esri-feature': {
              prototype: { getFeaturesInArea: originalGetFeatures },
              maplibre: { create: jasmine.createSpy('create') },
            },
          },
        },
      };

      registerEsriFeatureHatchPatterns(smk);
      // Idempotent second call.
      registerEsriFeatureHatchPatterns(smk);

      const insideArea = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [[[-119.5, 49.85], [-119.45, 49.85], [-119.45, 49.9], [-119.5, 49.9], [-119.5, 49.85]]],
        },
      };

      const nonSharedInstance = { config: { id: 'area-restrictions' } };
      const delegated = await smk.TYPE.Layer['esri-feature'].prototype.getFeaturesInArea.call(
        nonSharedInstance,
        insideArea,
        {},
        {},
      );
      expect(originalGetFeatures).toHaveBeenCalledTimes(1);
      expect(delegated[0].properties.NAME).toBe('AR-1');
    });
  });
});
