import { of } from 'rxjs';
import {
  BANS_MUNICIPALITIES_SLD_PATH,
  clearActiveBanFeaturesCache,
} from '@app/utils/prohibition-categories';
import { BansFullDetailsComponent } from './bans-full-details.component';

const BAN_RING = [
  [-123, 49],
  [-122, 49],
  [-122, 50],
  [-123, 50],
  [-123, 49],
];

describe('BansFullDetailsComponent', () => {
  beforeEach(() => clearActiveBanFeaturesCache());
  afterEach(() => clearActiveBanFeaturesCache());

  function createComponent(category: string | null, features: any[] = []) {
    spyOn(window, 'fetch').and.returnValue(
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ features }),
      }) as any,
    );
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

  it('places bans-and-prohibitions-municipalities at index 0 before active category layers', async () => {
    const { component, getPreviewMapConfig, httpGet } = createComponent(
      'Category 1,3',
      [{ properties: { CATEGORY: 'Category 1' }, geometry: { type: 'Polygon', coordinates: [BAN_RING] } }],
    );

    await component.initMap();

    expect(httpGet).toHaveBeenCalledWith(BANS_MUNICIPALITIES_SLD_PATH, {
      responseType: 'text',
    });
    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat1',
    ]);
    expect(layers[0].where).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(/);
  });

  it('omits bans-and-prohibitions-municipalities when no active bans match or no category applies', async () => {
    const { component, getPreviewMapConfig } = createComponent('Category 1', []);

    await component.initMap();

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual(['bans-cat1']);
  });
});
