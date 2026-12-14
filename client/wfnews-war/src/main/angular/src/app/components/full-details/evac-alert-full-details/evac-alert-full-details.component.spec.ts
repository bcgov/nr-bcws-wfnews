import { of } from 'rxjs';
import {
  EVACUATION_DRAWING_INFO,
  EVACUATION_WHERE,
  FIRE_PERIMETER_DRAWING_INFO,
} from '@app/services/map-config.service/layers/evacuation-orders-and-alerts-wms.config';
import { EvacOrderFullDetailsComponent } from '../evac-order-full-details/evac-order-full-details.component';
import { EvacAlertFullDetailsComponent } from './evac-alert-full-details.component';

describe('EvacAlertFullDetailsComponent & EvacOrderFullDetailsComponent', () => {
  function createComponent(
    ComponentClass: typeof EvacAlertFullDetailsComponent | typeof EvacOrderFullDetailsComponent,
  ) {
    const getPreviewMapConfig = jasmine
      .createSpy('getPreviewMapConfig')
      .and.callFake((opt: any) => Promise.resolve(opt));

    const component: any = Object.create(ComponentClass.prototype);
    Object.assign(component, {
      evacData: { centroidLatitude: '49.5', centroidLongitude: '-123.5' },
      appConfigService: {
        getConfig: () => ({
          externalAppConfig: {
            AGOLperimetres: 'https://agol.example/perimeters/FeatureServer/0',
            AGOLevacOrders: 'https://agol.example/evac/FeatureServer/0',
          },
        }),
      },
      mapConfigService: { getPreviewMapConfig },
      fullDetailsMap: {
        setConfig: () => {},
        smk$: of({
          $viewer: { map: {} },
          showFeature: () => {},
        }),
      },
      publishedIncidentService: {
        fetchPublishedIncidentsList: () => of({ collection: [] }),
      },
      cdr: { detectChanges: () => {} },
    });
    return { component, getPreviewMapConfig };
  }

  it('excludes non-fire and All Clear records from agol-evac-orders on EvacAlertFullDetailsComponent', async () => {
    const { component, getPreviewMapConfig } = createComponent(EvacAlertFullDetailsComponent);

    await component.createMap([49.5, -123.5]);

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    expect(layers).toEqual([
      {
        type: 'esri-feature',
        id: 'agol-perimeters',
        title: 'Fire perimeters',
        serviceUrl: 'https://agol.example/perimeters/FeatureServer/0',
        isVisible: true,
        drawingInfo: FIRE_PERIMETER_DRAWING_INFO,
      },
      {
        type: 'esri-feature',
        id: 'agol-evac-orders',
        title: 'Evacuation Orders and Alerts',
        serviceUrl: 'https://agol.example/evac/FeatureServer/0',
        where: EVACUATION_WHERE,
        isVisible: true,
        drawingInfo: EVACUATION_DRAWING_INFO,
      },
    ]);
  });

  it('excludes non-fire and All Clear records from agol-evac-orders on EvacOrderFullDetailsComponent', async () => {
    const { component, getPreviewMapConfig } = createComponent(EvacOrderFullDetailsComponent);

    await component.createMap([49.5, -123.5]);

    const { layers } = getPreviewMapConfig.calls.mostRecent().args[0];
    const evacLayer = layers.find((l: any) => l.id === 'agol-evac-orders');
    expect(evacLayer).toEqual(
      jasmine.objectContaining({
        type: 'esri-feature',
        id: 'agol-evac-orders',
        serviceUrl: 'https://agol.example/evac/FeatureServer/0',
        where: EVACUATION_WHERE,
        isVisible: true,
        drawingInfo: EVACUATION_DRAWING_INFO,
      }),
    );
  });
});
