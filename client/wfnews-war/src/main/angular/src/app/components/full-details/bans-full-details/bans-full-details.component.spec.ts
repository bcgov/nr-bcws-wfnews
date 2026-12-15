import { of } from 'rxjs';
import { MUNICIPALITIES_TYPENAME } from '@app/utils/ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
  clearBanMunicipalitiesCache,
  prohibitionCategorySqlFilter,
} from '@app/utils/prohibition-categories';
import { BansFullDetailsComponent } from './bans-full-details.component';

const BAN_RING = [
  [-123, 49],
  [-122, 49],
  [-122, 50],
  [-123, 50],
  [-123, 49],
];

const MUNI_RING = [
  [-122.8, 49.2],
  [-122.6, 49.2],
  [-122.6, 49.4],
  [-122.8, 49.4],
  [-122.8, 49.2],
];

describe('BansFullDetailsComponent', () => {
  beforeEach(() => clearBanMunicipalitiesCache());
  afterEach(() => clearBanMunicipalitiesCache());

  function createComponent(
    category: string | null,
    banFeatures: any[] = [],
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
                properties: { ADMIN_AREA_NAME: 'City of Maple Ridge' },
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
    const load = jasmine.createSpy('load');

    const component: any = Object.create(BansFullDetailsComponent.prototype);
    Object.assign(component, {
      id: 'ban-1',
      banData: { centroidLatitude: '49', centroidLongitude: '-123' },
      appConfigService: {
        getConfig: () => ({
          mapServices: { openmapsBaseUrl: 'https://openmaps.example/wms' },
          externalAppConfig: {
            AGOLBansAndProhibitions: 'https://agol.example/bans/FeatureServer/0/',
          },
        }),
      },
      eventFeatureService: {
        getBan: () =>
          Promise.resolve({
            attributes: { CATEGORY: category },
            geometry: { rings: [[[ -123, 49 ], [ -122, 50 ]]] },
          }),
      },
      mapConfigService: { getPreviewMapConfig },
      fullDetailsMap: {
        setConfig: () => {},
        smk$: of({
          $viewer: {
            map: {},
            layerId: { 'bans-and-prohibitions-municipalities': { load } },
          },
        }),
      },
      publishedIncidentService: {
        fetchPublishedIncidentsList: () => of({ collection: [] }),
      },
      cdr: { detectChanges: () => {} },
    });
    return { component, getPreviewMapConfig, load, releaseFetch };
  }

  it('configures AGOL esri-feature layers and empty vector layer without waiting for fetch and loads municipalities after smk$ emits', async () => {
    const { component, getPreviewMapConfig, load, releaseFetch } =
      createComponent(
        'Category 1,3',
        [
          {
            attributes: { CATEGORY: 'Category 1' },
            geometry: { rings: [[...BAN_RING].reverse()] },
          },
        ],
        { deferFetch: true },
      );

    await component.initMap();

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat1',
    ]);
    expect(layers[0].type).toBe('vector');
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
      id: 'bans-cat1',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(1),
      drawingInfo: BANS_CAT1_DRAWING_INFO,
    }));
    expect(load).not.toHaveBeenCalled();

    releaseFetch();
    await new Promise((r) => setTimeout(r));
    expect(load).toHaveBeenCalledTimes(1);
    expect(
      load.calls.mostRecent().args[0].features.map(
        (f: any) => f.properties.ADMIN_AREA_NAME,
      ),
    ).toEqual(['City of Maple Ridge']);
  });

  it('omits bans-and-prohibitions-municipalities and skips WFS when no category applies', async () => {
    const { component, getPreviewMapConfig, load } = createComponent(null, []);

    await component.initMap();
    await new Promise((r) => setTimeout(r));

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers).toEqual([]);
    expect(load).not.toHaveBeenCalled();
  });
});
