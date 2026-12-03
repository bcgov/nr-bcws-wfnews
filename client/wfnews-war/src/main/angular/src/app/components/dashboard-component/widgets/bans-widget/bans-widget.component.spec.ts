import { of } from 'rxjs';
import {
  ACTIVE_BANS_TYPENAME,
  MUNICIPALITIES_TYPENAME,
} from '@app/utils/ban-municipalities-filter';
import {
  BANS_MUNICIPALITIES_VECTOR_STYLE,
  clearBanMunicipalitiesCache,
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
      const text = String(url);
      const features = text.includes(encodeURIComponent(ACTIVE_BANS_TYPENAME))
        ? banFeatures
        : text.includes(encodeURIComponent(MUNICIPALITIES_TYPENAME))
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
    const httpGet = jasmine
      .createSpy('get')
      .and.callFake((url: string) => of(`<sld source="${url}" />`));

    const widget: any = Object.create(BansWidget.prototype);
    Object.assign(widget, {
      appConfigService: {
        getConfig: () => ({
          mapServices: { openmapsBaseUrl: 'https://openmaps.example/wms' },
        }),
      },
      httpClient: { get: httpGet },
      mapConfigService: { getPreviewMapConfig },
      cdr: { detectChanges: () => {} },
    });
    return { widget, getPreviewMapConfig, httpGet, releaseFetch };
  }

  it('builds the preview map without waiting for WFS and loads municipalities in initMap', async () => {
    const { widget, getPreviewMapConfig, httpGet, releaseFetch } = setupWidget(
      [
        {
          properties: { CATEGORY: 'Category 1' },
          geometry: { type: 'Polygon', coordinates: [BAN_RING] },
        },
      ],
      { deferFetch: true },
    );

    widget.ngAfterViewInit();
    await new Promise((r) => setTimeout(r));

    expect(httpGet).not.toHaveBeenCalledWith(
      jasmine.stringMatching(/bans-and-prohibitions-municipalities\.sld/),
      jasmine.anything(),
    );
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
