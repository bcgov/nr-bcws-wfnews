import { of } from 'rxjs';
import { MUNICIPALITIES_TYPENAME } from '@app/utils/ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  clearBanMunicipalitiesCache,
  prohibitionCategorySqlFilter,
} from '@app/utils/prohibition-categories';
import { IncidentHeaderPanelComponent } from './incident-header-panel.component';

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

describe('IncidentHeaderPanelComponent banLayers', () => {
  beforeEach(() => clearBanMunicipalitiesCache());
  afterEach(() => clearBanMunicipalitiesCache());

  function createComponent(
    banCategories: {
      isCat1: boolean;
      isCat2: boolean;
      isCat3: boolean;
    },
    banFeatures: any[] = [],
    options: { deferFetch?: boolean } = {},
  ) {
    let releaseFetch: (() => void) | undefined;
    const gate = options.deferFetch
      ? new Promise<void>((resolve) => {
          releaseFetch = resolve;
        })
      : Promise.resolve();

    const fetchSpy = spyOn(window, 'fetch').and.callFake(
      async (url: RequestInfo | URL) => {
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
      },
    );
    const component: any = Object.create(IncidentHeaderPanelComponent.prototype);
    Object.assign(component, {
      params: { eventNumber: '123' },
      banCategories,
      cdr: { detectChanges: () => {} },
      agolService: {
        getBansAndProhibitionsById: () => of(null),
      },
    });
    return { component, fetchSpy, releaseFetch };
  }

  it('returns AGOL esri-feature layers and an empty vector layer without waiting for fetch and loads municipalities in initMap', async () => {
    const { component, releaseFetch } = createComponent(
      { isCat1: true, isCat2: true, isCat3: false },
      [
        {
          attributes: { CATEGORY: 'Category 2' },
          geometry: { rings: [[...BAN_RING].reverse()] },
        },
      ],
      { deferFetch: true },
    );

    const layers = await component.banLayers(
      'https://openmaps.example/wms',
      'https://agol.example/bans/FeatureServer/0',
    );

    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat2',
      'bans-cat1',
    ]);
    expect(layers[0].type).toBe('vector');
    expect(layers[0].data).toEqual({ type: 'FeatureCollection', features: [] });
    expect(layers[1]).toEqual(jasmine.objectContaining({
      type: 'esri-feature',
      id: 'bans-cat2',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(2),
      drawingInfo: BANS_CAT2_DRAWING_INFO,
    }));
    expect(layers[2]).toEqual(jasmine.objectContaining({
      type: 'esri-feature',
      id: 'bans-cat1',
      serviceUrl: 'https://agol.example/bans/FeatureServer/0',
      where: prohibitionCategorySqlFilter(1),
      drawingInfo: BANS_CAT1_DRAWING_INFO,
    }));

    const load = jasmine.createSpy('load');
    component.initMap({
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
    ).toEqual(['City of Maple Ridge']);
  });

  it('omits bans-and-prohibitions-municipalities and skips WFS when no category applies', async () => {
    const { component, fetchSpy } = createComponent({
      isCat1: false,
      isCat2: false,
      isCat3: false,
    });

    const layers = await component.banLayers(
      'https://openmaps.example/wms',
      'https://agol.example/bans/FeatureServer/0',
    );

    expect(layers).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
