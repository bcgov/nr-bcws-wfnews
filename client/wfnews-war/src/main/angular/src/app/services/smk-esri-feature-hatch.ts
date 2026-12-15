import * as turf from '@turf/turf';
import {
  fetchAgolBansFeatureCollection,
  GeoJsonFeatureCollection,
} from '@app/utils/ban-municipalities-filter';
import { parseProhibitionCategories } from '@app/utils/prohibition-categories';
import { queryAllFeatures } from '@app/utils/arcgis-query';

export type HatchStyle = 'esriSFSBackwardDiagonal' | 'esriSFSForwardDiagonal';

export interface HatchSpec {
  style: HatchStyle;
  color: string;
  size: number;
  lineWidth: number;
  patternId: string;
}

const HATCH_STYLES: ReadonlySet<string> = new Set<HatchStyle>([
  'esriSFSBackwardDiagonal',
  'esriSFSForwardDiagonal',
]);

const DEFAULT_COLOR = '#3388ff';

function esriColorToRgba(color: any): string | null {
  if (!Array.isArray(color) || color.length < 3) {
    return null;
  }
  const alpha = color.length > 3 ? Number(color[3]) / 255 : 1;
  return `rgba(${Number(color[0])},${Number(color[1])},${Number(color[2])},${alpha})`;
}

function readSimpleSymbolPaint(drawingInfo: any): {
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
} {
  const symbol = drawingInfo?.renderer?.symbol;
  const fillColor = esriColorToRgba(symbol?.color) ?? DEFAULT_COLOR;
  const outline = symbol?.outline || (symbol?.type === 'esriSLS' ? symbol : null);
  const strokeColor = esriColorToRgba(outline?.color) ?? DEFAULT_COLOR;
  const strokeWidth = outline?.width != null ? Number(outline.width) : 2;
  return { fillColor, strokeColor, strokeWidth };
}

/**
 * Extracts a diagonal hatch specification from a simple Esri SFS renderer when
 * `symbol.style` is `esriSFSBackwardDiagonal` or `esriSFSForwardDiagonal`.
 */
export function getSimpleHatchSpec(drawingInfo: any): HatchSpec | null {
  const renderer = drawingInfo?.renderer;
  if (renderer?.type !== 'simple') {
    return null;
  }
  const symbol = renderer.symbol;
  if (symbol?.type !== 'esriSFS' || !HATCH_STYLES.has(symbol.style)) {
    return null;
  }

  const rawColor =
    Array.isArray(symbol.color) && symbol.color.length >= 3
      ? symbol.color
      : [0, 0, 0, 255];
  const r = Number(rawColor[0]);
  const g = Number(rawColor[1]);
  const b = Number(rawColor[2]);
  const a = rawColor.length > 3 ? Number(rawColor[3]) : 255;

  const size = Number(symbol.hatchSize) || 16;
  const lineWidth = Number(symbol.hatchWidth) || 1;
  const style = symbol.style as HatchStyle;

  return {
    style,
    color: `rgba(${r},${g},${b},${a / 255})`,
    size,
    lineWidth,
    patternId: `smk-hatch-${style}-${r}-${g}-${b}-${a}-${size}-${lineWidth}`,
  };
}

/**
 * Renders a seamless 45-degree diagonal hatch tile for MapLibre `fill-pattern`.
 */
export function createHatchImageData(
  spec: HatchSpec,
  pixelRatio = 2,
): { width: number; height: number; data: Uint8ClampedArray } {
  const s = spec.size;
  const dim = Math.max(1, Math.round(s * pixelRatio));
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: dim, height: dim, data: new Uint8ClampedArray(dim * dim * 4) };
  }

  ctx.scale(pixelRatio, pixelRatio);
  ctx.strokeStyle = spec.color;
  ctx.lineWidth = spec.lineWidth;
  ctx.lineCap = 'square';

  ctx.beginPath();
  if (spec.style === 'esriSFSBackwardDiagonal') {
    // Forward slash (/): draw across adjacent tile boundaries for seamless wrapping.
    ctx.moveTo(-s, s);
    ctx.lineTo(s, -s);
    ctx.moveTo(-s, 2 * s);
    ctx.lineTo(2 * s, -s);
    ctx.moveTo(0, 2 * s);
    ctx.lineTo(2 * s, 0);
  } else {
    // Backslash (\): draw across adjacent tile boundaries for seamless wrapping.
    ctx.moveTo(-s, 0);
    ctx.lineTo(s, 2 * s);
    ctx.moveTo(-s, -s);
    ctx.lineTo(2 * s, 2 * s);
    ctx.moveTo(0, -s);
    ctx.lineTo(2 * s, s);
  }
  ctx.stroke();

  const img = ctx.getImageData(0, 0, dim, dim);
  return { width: dim, height: dim, data: img.data };
}

function ensureHatchImage(map: any, spec: HatchSpec): void {
  if (!map || typeof map.addImage !== 'function') {
    return;
  }
  if (typeof map.hasImage === 'function' && map.hasImage(spec.patternId)) {
    return;
  }
  map.addImage(spec.patternId, createHatchImageData(spec, 2), { pixelRatio: 2 });
}

function applyHatchToLayerSpec(spec: any, hatch: HatchSpec | null, viewerMap: any) {
  if (!hatch || !spec || !Array.isArray(spec.layers)) {
    return spec;
  }

  ensureHatchImage(viewerMap, hatch);

  const updatedLayers = spec.layers.map((layer: any) => {
    if (layer?.type !== 'fill') {
      return layer;
    }
    const paint = { ...(layer.paint || {}) };
    delete paint['fill-color'];
    paint['fill-pattern'] = hatch.patternId;
    return { ...layer, paint };
  });

  const prevOnAdd = spec._smk_onAdd;
  const onAdd = (map: any) => {
    ensureHatchImage(map, hatch);
    if (typeof prevOnAdd === 'function') {
      return prevOnAdd(map);
    }
    return undefined;
  };

  return {
    ...spec,
    layers: updatedLayers,
    _smk_onAdd: onAdd,
  };
}

/**
 * Filters a shared AGOL bans GeoJSON FeatureCollection for a single category (1, 2, or 3).
 */
export function filterBansFeatureCollectionByCategory(
  fc: GeoJsonFeatureCollection | null,
  category: 1 | 2 | 3,
): GeoJsonFeatureCollection {
  const features = (fc?.features || []).filter((feature) => {
    const parsed = parseProhibitionCategories(feature?.properties?.CATEGORY);
    if (category === 1) {
      return parsed.isCat1;
    }
    if (category === 2) {
      return parsed.isCat2;
    }
    return parsed.isCat3;
  });
  return { type: 'FeatureCollection', features };
}

function isSharedBansCategory(value: any): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}

function createSharedBansMapLibreSpec(cfg: any, viewer: any, layerKey: string) {
  const viewerMap = viewer?.map;
  const sourceId = `_smk_esri_ft_${cfg.id}`;
  const opacity = cfg.opacity != null ? cfg.opacity : 1;
  const hatch = getSimpleHatchSpec(cfg.drawingInfo);
  const { fillColor, strokeColor, strokeWidth } = readSimpleSymbolPaint(cfg.drawingInfo);

  return fetchAgolBansFeatureCollection(cfg.serviceUrl).then((fc) => {
    if (!fc) {
      // SMK keeps this empty layer for good unless the next toggle can create it again.
      if (viewer?.layerIdPromise) {
        viewer.layerIdPromise[layerKey] = null;
      }
      return {
        sourceId,
        source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        layers: [],
      };
    }

    const data = filterBansFeatureCollectionByCategory(fc, cfg.sharedBansCategory);
    const fillPaint = hatch
      ? { 'fill-pattern': hatch.patternId, 'fill-opacity': opacity }
      : { 'fill-color': fillColor, 'fill-opacity': opacity };

    if (hatch) {
      ensureHatchImage(viewerMap, hatch);
    }

    const spec: any = {
      esri: true,
      sourceId,
      source: {
        type: 'geojson',
        data,
        attribution: cfg.attribution || '',
      },
      layers: [
        {
          id: `${sourceId}_fill`,
          type: 'fill',
          source: sourceId,
          filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          paint: fillPaint,
        },
        {
          id: `${sourceId}_line`,
          type: 'line',
          source: sourceId,
          filter: [
            'in',
            ['geometry-type'],
            ['literal', ['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']],
          ],
          paint: {
            'line-color': strokeColor,
            'line-width': strokeWidth,
            'line-opacity': opacity,
          },
        },
        {
          id: `${sourceId}_circle`,
          type: 'circle',
          source: sourceId,
          filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
          paint: {
            'circle-radius': 5,
            'circle-color': fillColor,
            'circle-opacity': opacity,
            'circle-stroke-color': strokeColor,
            'circle-stroke-width': 1,
          },
        },
      ],
    };

    if (hatch) {
      spec._smk_onAdd = (map: any) => {
        ensureHatchImage(map, hatch);
      };
    }

    return spec;
  });
}

function featureIntersectsArea(feature: any, area: any): boolean {
  if (!feature?.geometry || !area) {
    return false;
  }
  try {
    return turf.booleanIntersects(feature, area);
  } catch {
    return false;
  }
}

// Asks AGOL which Bans touch the area. It tests the full shapes and sends back only ids.
function identifyBansOnServer(cfg: any, area: any): Promise<{ field: string; ids: Set<any> }> {
  const params = new URLSearchParams({
    where: cfg.where || '1=1',
    geometry: turf.bbox(area).join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    returnIdsOnly: 'true',
    f: 'json',
  });
  const url = `${String(cfg.serviceUrl).replace(/\/+$/, '')}/query?${params}`;
  return queryAllFeatures(url).then((data) => ({
    field: data.objectIdFieldName || 'OBJECTID',
    ids: new Set(data.objectIds || []),
  }));
}

/** Draws Esri diagonal hatches, and gives the Ban layers one shared fetch and identify. */
export function registerEsriFeatureHatchPatterns(SMK: any): void {
  const EsriFeatureLayer = SMK?.TYPE?.Layer?.['esri-feature'];
  const EsriFeatureMapLibreLayer = EsriFeatureLayer?.['maplibre'];

  if (EsriFeatureMapLibreLayer && !EsriFeatureMapLibreLayer._wfnewsHatchPatched) {
    const originalCreate = EsriFeatureMapLibreLayer.create;
    if (typeof originalCreate === 'function') {
      EsriFeatureMapLibreLayer._wfnewsHatchPatched = true;
      EsriFeatureMapLibreLayer.create = function (layers: any[], zIndex: any) {
        const cfg = layers?.[0]?.config;
        const viewerMap = this?.map;

        if (isSharedBansCategory(cfg?.sharedBansCategory)) {
          // SMK keys layerIdPromise by the joined layer ids.
          const layerKey = (layers || []).map((layer: any) => layer.id ?? layer.config?.id).join('##');
          return createSharedBansMapLibreSpec(cfg, this, layerKey);
        }

        const hatch = getSimpleHatchSpec(cfg?.drawingInfo);
        return Promise.resolve(originalCreate.call(this, layers, zIndex)).then((spec) =>
          applyHatchToLayerSpec(spec, hatch, viewerMap),
        );
      };
    }
  }

  if (EsriFeatureLayer?.prototype && !EsriFeatureLayer.prototype._wfnewsIdentifyPatched) {
    const originalGetFeaturesInArea = EsriFeatureLayer.prototype.getFeaturesInArea;
    if (typeof originalGetFeaturesInArea === 'function') {
      EsriFeatureLayer.prototype._wfnewsIdentifyPatched = true;
      EsriFeatureLayer.prototype.getFeaturesInArea = function (area: any, view: any, option: any) {
        const features = option?.layer?.source?.data?.features;
        if (isSharedBansCategory(this.config?.sharedBansCategory) && Array.isArray(features)) {
          // The drawn shapes are simplified, so they answer only when the server cannot.
          return identifyBansOnServer(this.config, area)
            .then(({ field, ids }) =>
              features.filter((feature: any) => ids.has(feature?.properties?.[field])),
            )
            .catch(() => features.filter((feature: any) => featureIntersectsArea(feature, area)))
            .then((matches: any[]) => {
              if (!matches.length) {
                return Promise.reject(new Error('no features'));
              }
              return matches.map((feature: any) => ({
                ...feature,
                properties: { ...(feature.properties || {}) },
              }));
            });
        }

        return originalGetFeaturesInArea.call(this, area, view, option);
      };
    }
  }
}
