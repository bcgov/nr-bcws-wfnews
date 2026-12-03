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
  ) {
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
    const httpGet = jasmine
      .createSpy('get')
      .and.callFake((url: string) => of(`<sld source="${url}" />`));

    const component: any = Object.create(IncidentHeaderPanelComponent.prototype);
    Object.assign(component, {
      params: { eventNumber: '123' },
      banCategories,
      http: { get: httpGet },
      agolService: {
        getBansAndProhibitionsById: () => of(null),
      },
    });
    return { component, httpGet };
  }

  it('places bans-and-prohibitions-municipalities vector layer at index 0 before active category layers', async () => {
    const { component, httpGet } = createComponent(
      { isCat1: true, isCat2: true, isCat3: false },
      [{ properties: { CATEGORY: 'Category 2' }, geometry: { type: 'Polygon', coordinates: [BAN_RING] } }],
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
    expect(layers[0].data.features.map((f: any) => f.properties.ADMIN_AREA_NAME)).toEqual([
      'City of Maple Ridge',
    ]);
  });

  it('omits bans-and-prohibitions-municipalities when no category applies', async () => {
    const { component } = createComponent({
      isCat1: false,
      isCat2: false,
      isCat3: false,
    });

    const layers = await component.banLayers('https://openmaps.example/wms');

    expect(layers).toEqual([]);
  });
});
