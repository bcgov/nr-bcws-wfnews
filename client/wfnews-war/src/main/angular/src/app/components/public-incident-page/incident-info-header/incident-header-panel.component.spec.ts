import { of } from 'rxjs';
import {
  ACTIVE_BANS_TYPENAME,
  MUNICIPALITIES_TYPENAME,
} from '@app/utils/ban-municipalities-filter';
import { clearBanMunicipalitiesCache } from '@app/utils/prohibition-categories';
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
        const text = String(url);
        const features = text.includes(encodeURIComponent(ACTIVE_BANS_TYPENAME))
          ? banFeatures
          : text.includes(encodeURIComponent(MUNICIPALITIES_TYPENAME))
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
    const httpGet = jasmine
      .createSpy('get')
      .and.callFake((url: string) => of(`<sld source="${url}" />`));

    const component: any = Object.create(IncidentHeaderPanelComponent.prototype);
    Object.assign(component, {
      params: { eventNumber: '123' },
      banCategories,
      http: { get: httpGet },
      cdr: { detectChanges: () => {} },
      agolService: {
        getBansAndProhibitionsById: () => of(null),
      },
    });
    return { component, httpGet, fetchSpy, releaseFetch };
  }

  it('returns an empty vector layer without waiting for WFS and loads municipalities in initMap', async () => {
    const { component, httpGet, releaseFetch } = createComponent(
      { isCat1: true, isCat2: true, isCat3: false },
      [
        {
          properties: { CATEGORY: 'Category 2' },
          geometry: { type: 'Polygon', coordinates: [BAN_RING] },
        },
      ],
      { deferFetch: true },
    );

    const layers = await component.banLayers('https://openmaps.example/wms');

    expect(httpGet).not.toHaveBeenCalledWith(
      jasmine.stringMatching(/bans-and-prohibitions-municipalities\.sld/),
      jasmine.anything(),
    );
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat2',
      'bans-cat1',
    ]);
    expect(layers[0].type).toBe('vector');
    expect(layers[0].data).toEqual({ type: 'FeatureCollection', features: [] });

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

    const layers = await component.banLayers('https://openmaps.example/wms');

    expect(layers).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
