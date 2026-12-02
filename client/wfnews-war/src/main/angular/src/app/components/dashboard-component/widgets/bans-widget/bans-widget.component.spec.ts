import { of } from 'rxjs';
import {
  BANS_MUNICIPALITIES_SLD_PATH,
  clearActiveBanFeaturesCache,
} from '@app/utils/prohibition-categories';
import { BansWidget } from './bans-widget.component';

const BAN_RING = [
  [-119.6, 49.8],
  [-119.3, 49.8],
  [-119.3, 50.0],
  [-119.6, 50.0],
  [-119.6, 49.8],
];

describe('BansWidget', () => {
  beforeEach(() => clearActiveBanFeaturesCache());
  afterEach(() => clearActiveBanFeaturesCache());

  function setupWidget(features: any[]) {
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
    return { widget, getPreviewMapConfig, httpGet };
  }

  it('places bans-and-prohibitions-municipalities first in preview layers above ban categories', async () => {
    const { widget, getPreviewMapConfig, httpGet } = setupWidget([
      {
        properties: { CATEGORY: 'Category 1' },
        geometry: { type: 'Polygon', coordinates: [BAN_RING] },
      },
    ]);

    widget.ngAfterViewInit();
    await new Promise((r) => setTimeout(r));

    expect(httpGet).toHaveBeenCalledWith(BANS_MUNICIPALITIES_SLD_PATH, {
      responseType: 'text',
    });
    expect(getPreviewMapConfig).toHaveBeenCalledTimes(1);

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat3',
      'bans-cat2',
      'bans-cat1',
    ]);
    expect(layers[0].isQueryable).toBe(false);
    expect(layers[0].layerName).toBe(
      'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP',
    );
    expect(layers[0].where).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(/);
    expect(widget.startupComplete).toBe(true);
  });

  it('omits bans-and-prohibitions-municipalities when no active bans exist', async () => {
    const { widget, getPreviewMapConfig } = setupWidget([]);

    widget.ngAfterViewInit();
    await new Promise((r) => setTimeout(r));

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-cat3',
      'bans-cat2',
      'bans-cat1',
    ]);
  });
});
