import { of } from 'rxjs';
import { BANS_MUNICIPALITIES_SLD_PATH } from '@app/utils/prohibition-categories';
import { BansWidget } from './bans-widget.component';

describe('BansWidget', () => {
  it('places bans-and-prohibitions-municipalities first in preview layers above ban categories', async () => {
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
    expect(widget.startupComplete).toBe(true);
  });
});
