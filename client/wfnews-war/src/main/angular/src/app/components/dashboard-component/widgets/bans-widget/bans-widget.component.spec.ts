import { MUNICIPALITIES_TYPENAME } from '@app/utils/ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
  BANS_MUNICIPALITIES_VECTOR_STYLE,
  clearBanMunicipalitiesCache,
  prohibitionCategorySqlFilter,
} from '@app/utils/prohibition-categories';
import { BansWidget } from './bans-widget.component';

const BAN_RING = [
  [-119.6, 49.8],
  [-119.3, 49.8],
  [-119.3, 50.0],
  [-119.6, 50.0],
  [-119.6, 49.8],
];

const MUNI_RING = [
  [-119.52, 49.86],
  [-119.42, 49.86],
  [-119.42, 49.94],
  [-119.52, 49.94],
  [-119.52, 49.86],
];

describe('BansWidget', () => {
  beforeEach(() => clearBanMunicipalitiesCache());
  afterEach(() => clearBanMunicipalitiesCache());

  function setupWidget(
    banFeatures: any[],
    options: { deferFetch?: boolean } = {},
  ) {
    let releaseFetch: (() => void) | undefined;
    const gate = options.deferFetch
      ? new Promise<void>((resolve) => {
          releaseFetch = resolve;
        })
      : Promise.resolve();

    spyOn(window, 'fetch').and.callFake(async (url: RequestInfo | URL) => {
      await gate;
      const parsed = new URL(String(url));
      const features =
        parsed.origin === 'https://agol.example' &&
        parsed.pathname === '/bans/FeatureServer/0/query'
          ? banFeatures
          : parsed.searchParams.get('typename') === MUNICIPALITIES_TYPENAME
          ? [
              {
                type: 'Feature',
                properties: { ADMIN_AREA_NAME: 'City of Kelowna' },
                geometry: { type: 'Polygon', coordinates: [MUNI_RING] },
              },
            ]
          : [];
      return {
        ok: true,
        json: () => Promise.resolve({ features }),
      } as any;
    });
    const getPreviewMapConfig = jasmine
      .createSpy('getPreviewMapConfig')
      .and.callFake((opt: any) => Promise.resolve(opt));

    const widget: any = Object.create(BansWidget.prototype);
    Object.assign(widget, {
      appConfigService: {
        getConfig: () => ({
          mapServices: { openmapsBaseUrl: 'https://openmaps.example/wms' },
          externalAppConfig: {
            AGOLBansAndProhibitions: 'https://agol.example/bans/FeatureServer/0/',
          },
        }),
      },
      mapConfigService: { getPreviewMapConfig },
      cdr: { detectChanges: () => {} },
    });
    return { widget, getPreviewMapConfig, releaseFetch };
  }

  it('builds the preview map with AGOL esri-feature layers without waiting for fetch and loads municipalities in initMap', async () => {
    const { widget, getPreviewMapConfig, releaseFetch } = setupWidget(
      [
        {
          attributes: { CATEGORY: 'Category 1' },
          geometry: { rings: [[...BAN_RING].reverse()] },
        },
      ],
      { deferFetch: true },
    );

    widget.ngAfterViewInit();
    await new Promise((r) => setTimeout(r));

    expect(getPreviewMapConfig).toHaveBeenCalledTimes(1);
    expect(widget.startupComplete).toBe(true);

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat2',
      'bans-cat1',
    ]);
    expect(layers[0].type).toBe('vector');
    expect(layers[0].isQueryable).toBe(false);
    expect(layers[0].style).toEqual(BANS_MUNICIPALITIES_VECTOR_STYLE);
    expect(layers[0].data).toEqual({ type: 'FeatureCollection', features: [] });

    expect(layers[1]).toEqual(jasmine.objectContaining({
      type: 'esri-feature',
      id: 'bans-cat3',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(3),
      drawingInfo: BANS_CAT3_DRAWING_INFO,
    }));
    expect(layers[2]).toEqual(jasmine.objectContaining({
      type: 'esri-feature',
      id: 'bans-cat2',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(2),
      drawingInfo: BANS_CAT2_DRAWING_INFO,
    }));
    expect(layers[3]).toEqual(jasmine.objectContaining({
      type: 'esri-feature',
      id: 'bans-cat1',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(1),
      drawingInfo: BANS_CAT1_DRAWING_INFO,
    }));

    const load = jasmine.createSpy('load');
    widget.initMap({
      $viewer: {
        map: {},
        layerId: { 'bans-and-prohibitions-municipalities': { load } },
      },
    });
    expect(load).not.toHaveBeenCalled();

    releaseFetch();
    await new Promise((r) => setTimeout(r));
    expect(load).toHaveBeenCalledTimes(1);
    expect(
      load.calls.mostRecent().args[0].features.map(
        (f: any) => f.properties.ADMIN_AREA_NAME,
      ),
    ).toEqual(['City of Kelowna']);
  });

  it('keeps the empty vector layer and does not call load when no active bans exist', async () => {
    const { widget, getPreviewMapConfig } = setupWidget([]);

    widget.ngAfterViewInit();
    await new Promise((r) => setTimeout(r));

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat2',
      'bans-cat1',
    ]);

    const load = jasmine.createSpy('load');
    widget.initMap({
      $viewer: {
        map: {},
        layerId: { 'bans-and-prohibitions-municipalities': { load } },
      },
    });
    await new Promise((r) => setTimeout(r));
    expect(load).not.toHaveBeenCalled();
  });
});
