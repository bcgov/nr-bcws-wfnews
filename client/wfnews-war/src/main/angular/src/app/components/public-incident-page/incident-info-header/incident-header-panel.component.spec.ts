import { of } from 'rxjs';
import { BANS_MUNICIPALITIES_SLD_PATH } from '@app/utils/prohibition-categories';
import { IncidentHeaderPanelComponent } from './incident-header-panel.component';

describe('IncidentHeaderPanelComponent banLayers', () => {
  function createComponent(banCategories: {
    isCat1: boolean;
    isCat2: boolean;
    isCat3: boolean;
  }) {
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

  it('places bans-and-prohibitions-municipalities at index 0 before active category layers', async () => {
    const { component, httpGet } = createComponent({
      isCat1: true,
      isCat2: true,
      isCat3: false,
    });

    const layers = await component.banLayers('https://openmaps.example/wms');

    expect(httpGet).toHaveBeenCalledWith(BANS_MUNICIPALITIES_SLD_PATH, {
      responseType: 'text',
    });
    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-municipalities',
      'bans-cat2',
      'bans-cat1',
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
