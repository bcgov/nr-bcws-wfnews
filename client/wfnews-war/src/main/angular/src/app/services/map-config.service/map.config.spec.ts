import { previewMapConfig, reportOfFireMapConfig } from './map.config';
import { AbmsMunicipalitiesLayerConfig } from './layers/abms-municipalities.config';
import {
  AREA_RESTRICTIONS_DRAWING_INFO,
  AreaRestrictionsLayerConfig,
} from './layers/area-restrictions.config';
import { BansAndProhibitionsLayerConfig } from './layers/bans-and-prohibitions.config';
import { LayerDisplayConfig } from './layer-display.config';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
  BANS_MUNICIPALITIES_VECTOR_STYLE,
  prohibitionCategorySqlFilter,
} from '@app/utils/prohibition-categories';

const zoomTool = (option?: Parameters<typeof previewMapConfig>[0]) =>
  previewMapConfig(option).tools.find((tool: any) => tool.type === 'zoom') as any;

describe('previewMapConfig basemap', () => {
  it('starts on Terrain, as the main map does', () => {
    expect(previewMapConfig().viewer.baseMap).toBe('topography');
  });

  it('uses an explicit basemap when requested', () => {
    expect(previewMapConfig({ baseMap: 'offline' }).viewer.baseMap).toBe('offline');
  });
});

describe('reportOfFireMapConfig basemap', () => {
  it('defaults to Terrain and accepts offline basemap override', () => {
    expect(reportOfFireMapConfig(null, null, 'desktop', null).viewer.baseMap).toBe('topography');
    expect(reportOfFireMapConfig(null, null, 'desktop', null, 'offline').viewer.baseMap).toBe('offline');
  });
});

describe('previewMapConfig zoom', () => {
  it('has no zoom by default', () => {
    expect(zoomTool()).toEqual(jasmine.objectContaining({
      enabled: false, control: false, mouseWheel: false, doubleClick: false, box: false,
    }));
  });

  it('gives the +/- control alone for a picture with a control', () => {
    expect(zoomTool({ zoomControl: true })).toEqual(jasmine.objectContaining({
      enabled: true, control: true, mouseWheel: false, doubleClick: false, box: false,
    }));
  });

  it('gives the gestures with no buttons for a map the user explores', () => {
    expect(zoomTool({ zoomGestures: true })).toEqual(jasmine.objectContaining({
      enabled: true, control: false, mouseWheel: true, doubleClick: true, box: true,
    }));
  });
});

describe('AbmsMunicipalitiesLayerConfig', () => {
  const layerSettings = { openmapsBaseUrl: 'https://openmaps.example/wms' } as any;

  it('includes both abms-municipalities and bans-and-prohibitions-municipalities from ABMS_MUNICIPALITIES_SP', () => {
    const layers = AbmsMunicipalitiesLayerConfig(layerSettings);
    const baseLayer = layers.find((l) => l.id === 'abms-municipalities');
    const bansOverlay = layers.find((l) => l.id === 'bans-and-prohibitions-municipalities') as any;

    expect(baseLayer).toBeDefined();
    expect(baseLayer.layerName).toBe('pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP');

    expect(bansOverlay).toBeDefined();
    expect(bansOverlay.type).toBe('vector');
    expect(bansOverlay.serviceUrl).toBe('https://openmaps.example/wms');
    expect(bansOverlay.data).toEqual({ type: 'FeatureCollection', features: [] });
    expect(bansOverlay.style).toEqual(BANS_MUNICIPALITIES_VECTOR_STYLE);
    expect(bansOverlay.isQueryable).toBe(true);
    expect(bansOverlay.titleAttribute).toBe('ADMIN_AREA_NAME');
    expect(bansOverlay.sld).toBeUndefined();
    expect(bansOverlay.layerName).toBeUndefined();
  });
});

describe('LayerDisplayConfig', () => {
  it('places bans-and-prohibitions-municipalities hidden from layer tree and drawn above bans layers', () => {
    const display = LayerDisplayConfig({});
    const idx = (id: string) => display.findIndex((item) => item.id === id);

    const muniIdx = idx('bans-and-prohibitions-municipalities');
    expect(muniIdx).toBeGreaterThan(-1);
    expect(display[muniIdx]).toEqual(jasmine.objectContaining({
      id: 'bans-and-prohibitions-municipalities',
      isVisible: false,
      showItem: false,
    }));

    expect(muniIdx).toBeLessThan(idx('bans-and-prohibitions-cat1'));
    expect(muniIdx).toBeLessThan(idx('bans-and-prohibitions-cat2'));
    expect(muniIdx).toBeLessThan(idx('bans-and-prohibitions-cat3'));
  });
});

describe('AreaRestrictionsLayerConfig', () => {
  it('configures area-restrictions as an AGOL esri-feature layer with local DataBC-matching hatch styling', () => {
    const layers = AreaRestrictionsLayerConfig({
      areaRestrictionsURL: 'https://agol.example/AreaRestrictions/FeatureServer/0',
      openmapsBaseUrl: 'https://openmaps.example/wms',
    } as any);

    expect(layers.length).toBe(2);
    const highlight = layers[1] as any;
    expect(highlight.id).toBe('area-restrictions-highlight');
    expect(highlight.type).toBe('wms');
    expect(highlight.serviceUrl).toBe('https://openmaps.example/wms');
    const layer = layers[0] as any;
    expect(layer.id).toBe('area-restrictions');
    expect(layer.type).toBe('esri-feature');
    expect(layer.serviceUrl).toBe('https://agol.example/AreaRestrictions/FeatureServer/0');
    expect(layer.drawingInfo).toEqual(AREA_RESTRICTIONS_DRAWING_INFO);
    expect(layer.layerName).toBeUndefined();
    expect(layer.styleName).toBeUndefined();
    expect(layer.sld).toBeUndefined();
  });
});

describe('BansAndProhibitionsLayerConfig', () => {
  it('configures cat1/2/3 as AGOL esri-feature layers with SQL filters and local drawingInfo', () => {
    const layers = BansAndProhibitionsLayerConfig({
      bansAndProhibitionsURL: 'https://agol.example/Bans/FeatureServer/0',
      bansPgUrl: 'https://pg.example',
      bansCaribooUrl: 'https://cariboo.example',
      bansKamloopsUrl: 'https://kamloops.example',
      bansNorthwestUrl: 'https://nw.example',
      bansSoutheastUrl: 'https://se.example',
      bansCoastalUrl: 'https://coastal.example',
      bansRestrictionsUrl: 'https://all.example',
    } as any);

    expect(layers.map((l: any) => l.id)).toEqual([
      'bans-and-prohibitions-cat1',
      'bans-and-prohibitions-cat2',
      'bans-and-prohibitions-cat3',
    ]);

    const expected = [
      { cat: 1 as const, drawingInfo: BANS_CAT1_DRAWING_INFO, opacity: 0.5 },
      { cat: 2 as const, drawingInfo: BANS_CAT2_DRAWING_INFO, opacity: 0.5 },
      { cat: 3 as const, drawingInfo: BANS_CAT3_DRAWING_INFO, opacity: 0.4 },
    ];
    layers.forEach((layer: any, i: number) => {
      expect(layer.type).toBe('esri-feature');
      expect(layer.serviceUrl).toBe('https://agol.example/Bans/FeatureServer/0');
      expect(layer.where).toBe(prohibitionCategorySqlFilter(expected[i].cat));
      expect(layer.drawingInfo).toEqual(expected[i].drawingInfo);
      expect(layer.sharedBansCategory).toBe(expected[i].cat);
      expect(layer.opacity).toBe(expected[i].opacity);
      expect(layer.layerName).toBeUndefined();
      expect(layer.sld).toBeUndefined();
    });
  });
});
