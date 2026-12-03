import { of } from 'rxjs';
import {
  ACTIVE_BANS_TYPENAME,
  MUNICIPALITIES_TYPENAME,
} from '@app/utils/ban-municipalities-filter';
import { clearBanMunicipalitiesCache } from '@app/utils/prohibition-categories';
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

  function createComponent(category: string | null, banFeatures: any[] = []) {
    spyOn(window, 'fetch').and.callFake((url: RequestInfo | URL) => {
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
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ features }),
      }) as any;
    });
    const getPreviewMapConfig = jasmine
      .createSpy('getPreviewMapConfig')
      .and.callFake((opt: any) => Promise.resolve(opt));
    const httpGet = jasmine
      .createSpy('get')
      .and.callFake((url: string) => of(`<sld source="${url}" />`));

    const component: any = Object.create(BansFullDetailsComponent.prototype);
    Object.assign(component, {
      id: 'ban-1',
      banData: { centroidLatitude: '49', centroidLongitude: '-123' },
      appConfigService: {
        getConfig: () => ({
          mapServices: { openmapsBaseUrl: 'https://openmaps.example/wms' },
        }),
      },
      httpClient: { get: httpGet },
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
        smk$: of({ $viewer: { map: {} } }),
      },
      publishedIncidentService: {
        fetchPublishedIncidentsList: () => of({ collection: [] }),
      },
      cdr: { detectChanges: () => {} },
    });
    return { component, getPreviewMapConfig, httpGet };
  }

  it('places bans-and-prohibitions-municipalities vector layer at index 0 before active category layers', async () => {
    const { component, getPreviewMapConfig, httpGet } = createComponent(
      'Category 1,3',
      [{ properties: { CATEGORY: 'Category 1' }, geometry: { type: 'Polygon', coordinates: [BAN_RING] } }],
    );

    await component.initMap();

    expect(httpGet).not.toHaveBeenCalledWith(
      jasmine.stringMatching(/bans-and-prohibitions-municipalities\.sld/),
      jasmine.anything(),
    );
    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat1',
    ]);
    expect(layers[0].type).toBe('vector');
    expect(layers[0].data.features.map((f: any) => f.properties.ADMIN_AREA_NAME)).toEqual([
      'City of Maple Ridge',
    ]);
  });

  it('omits bans-and-prohibitions-municipalities when no active bans match or no category applies', async () => {
    const { component, getPreviewMapConfig } = createComponent('Category 1', []);

    await component.initMap();

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual(['bans-cat1']);
  });
});
