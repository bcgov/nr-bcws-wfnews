import * as turf from '@turf/turf';
import { arcgisToGeoJSON } from '@terraformer/arcgis';

export const MUNICIPALITIES_TYPENAME =
  'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP';

export const BANS_MAX_ALLOWABLE_OFFSET = 0.001;
export const BANS_GEOMETRY_PRECISION = 5;

const DEFAULT_BUFFER_KM = 10;
const INTERSECT_SIMPLIFY_TOLERANCE = 0.005;
const SIMPLIFY_VERTEX_THRESHOLD = 200;

export interface ActiveBanFeature {
  category: string | null;
  geometry: any;
}

export interface MunicipalityFeature {
  type: 'Feature';
  id?: string | number;
  properties: Record<string, any>;
  geometry: any;
}

interface PreparedGeometry {
  bbox: number[];
  prepared: any;
}

const preparedCache = new WeakMap<object, PreparedGeometry>();

function isPolygonGeometry(geometry: any): boolean {
  return (
    !!geometry &&
    (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') &&
    Array.isArray(geometry.coordinates)
  );
}

function countVertices(coords: any): number {
  if (!Array.isArray(coords)) {
    return 0;
  }
  if (typeof coords[0] === 'number') {
    return 1;
  }
  let total = 0;
  for (const item of coords) {
    total += countVertices(item);
  }
  return total;
}

function hasValidRings(geometry: any): boolean {
  if (!isPolygonGeometry(geometry)) {
    return false;
  }
  if (geometry.type === 'Polygon') {
    return Array.isArray(geometry.coordinates[0]) && geometry.coordinates[0].length >= 4;
  }
  return geometry.coordinates.some(
    (poly: any) => Array.isArray(poly?.[0]) && poly[0].length >= 4,
  );
}

function simplifyPolygonCoords(polyCoords: any): any {
  if (countVertices(polyCoords) <= SIMPLIFY_VERTEX_THRESHOLD) {
    return polyCoords;
  }
  try {
    const simplified = turf.simplify(turf.polygon(polyCoords), {
      tolerance: INTERSECT_SIMPLIFY_TOLERANCE,
      highQuality: false,
    });
    if (
      Array.isArray(simplified?.geometry?.coordinates?.[0]) &&
      simplified.geometry.coordinates[0].length >= 4
    ) {
      return simplified.geometry.coordinates;
    }
  } catch {
    return polyCoords;
  }
  return polyCoords;
}

function prepareForIntersect(geometry: any): PreparedGeometry {
  const cached = preparedCache.get(geometry);
  if (cached) {
    return cached;
  }

  const feature = turf.feature(geometry);
  const bbox = turf.bbox(feature);
  let prepared = feature;

  if (countVertices(geometry.coordinates) > SIMPLIFY_VERTEX_THRESHOLD) {
    if (geometry.type === 'MultiPolygon') {
      prepared = turf.multiPolygon(
        geometry.coordinates.map((polyCoords: any) =>
          simplifyPolygonCoords(polyCoords),
        ),
      );
    } else {
      try {
        const simplified = turf.simplify(feature, {
          tolerance: INTERSECT_SIMPLIFY_TOLERANCE,
          highQuality: false,
        });
        if (hasValidRings(simplified?.geometry)) {
          prepared = simplified;
        }
      } catch {
        prepared = feature;
      }
    }
  }

  const entry = { bbox, prepared };
  preparedCache.set(geometry, entry);
  return entry;
}

function boxesOverlap(a: number[], b: number[], padDeg: number): boolean {
  return (
    a[0] <= b[2] + padDeg &&
    a[2] >= b[0] - padDeg &&
    a[1] <= b[3] + padDeg &&
    a[3] >= b[1] - padDeg
  );
}

function safeIntersects(a: any, b: any): boolean {
  try {
    return turf.booleanIntersects(a, b);
  } catch {
    return false;
  }
}

/**
 * Selects municipalities intersecting or within `bufferKm` kilometres of any
 * of the provided ban polygon geometries, returning the original full-detail
 * municipality features.
 */
export function selectBanMunicipalities(
  municipalities: MunicipalityFeature[],
  banGeometries: any[],
  options: { bufferKm?: number } = {},
): MunicipalityFeature[] {
  const validMunicipalities = (municipalities || []).filter((m) =>
    isPolygonGeometry(m?.geometry),
  );
  const validBans = (banGeometries || []).filter(isPolygonGeometry);
  if (!validMunicipalities.length || !validBans.length) {
    return [];
  }

  const bufferKm = options.bufferKm ?? DEFAULT_BUFFER_KM;
  const padDeg = bufferKm > 0 ? bufferKm / 50 : 0;
  const preparedBans = validBans.map((geom) => prepareForIntersect(geom));

  const selected: MunicipalityFeature[] = [];
  for (const muni of validMunicipalities) {
    const mPrep = prepareForIntersect(muni.geometry);
    const candidates = preparedBans.filter((b) =>
      boxesOverlap(mPrep.bbox, b.bbox, padDeg),
    );
    if (!candidates.length) {
      continue;
    }

    if (candidates.some((b) => safeIntersects(mPrep.prepared, b.prepared))) {
      selected.push(muni);
      continue;
    }

    if (bufferKm > 0) {
      let buffered: any = null;
      try {
        buffered = turf.buffer(mPrep.prepared, bufferKm, {
          units: 'kilometers',
          steps: 4,
        });
      } catch {
        buffered = null;
      }
      if (
        buffered &&
        candidates.some((b) => safeIntersects(buffered, b.prepared))
      ) {
        selected.push(muni);
      }
    }
  }

  return selected;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: any[];
}

let agolBansGeoJsonUrl: string | null = null;
let agolBansGeoJsonPromise: Promise<GeoJsonFeatureCollection | null> | null = null;
let municipalitiesPromise: Promise<MunicipalityFeature[] | null> | null = null;

export function clearBanMunicipalitiesCache(): void {
  agolBansGeoJsonUrl = null;
  agolBansGeoJsonPromise = null;
  municipalitiesPromise = null;
}

function buildWfsFeatureUrl(
  openmapsBaseUrl: string,
  typename: string,
  propertyName: string,
): string {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.1.0',
    request: 'GetFeature',
    srsName: 'EPSG:4326',
    typename,
    outputformat: 'application/json',
    propertyName,
  });
  return openmapsBaseUrl + (openmapsBaseUrl.includes('?') ? '&' : '?') + params;
}

export function buildAgolBansQueryUrl(agolBansUrl: string): string {
  const baseUrl = agolBansUrl.replace(/\/+$/, '');
  const params = new URLSearchParams({
    where: '1=1',
    outFields: '*',
    outSR: '4326',
    f: 'json',
    maxAllowableOffset: String(BANS_MAX_ALLOWABLE_OFFSET),
    geometryPrecision: String(BANS_GEOMETRY_PRECISION),
    cacheHint: 'true',
  });
  return `${baseUrl}/query?${params}`;
}

/**
 * Fetches generalized active bans Esri JSON (`f=json`) from AGOL FeatureServer,
 * converts it to GeoJSON via `@terraformer/arcgis`, and shares one cached
 * promise across all ban category layers and municipality filtering.
 * Returns `null` on request or AGOL error so callers retry next time.
 */
export function fetchAgolBansFeatureCollection(
  agolBansUrl: string,
): Promise<GeoJsonFeatureCollection | null> {
  if (!agolBansUrl) {
    return Promise.resolve(null);
  }
  const url = buildAgolBansQueryUrl(agolBansUrl);
  if (agolBansGeoJsonUrl !== url) {
    agolBansGeoJsonUrl = url;
    agolBansGeoJsonPromise = null;
  }

  agolBansGeoJsonPromise ??= fetch(url)
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(resp.status)))
    .then((data): GeoJsonFeatureCollection => {
      if (data?.error) {
        throw new Error(data.error.message || 'AGOL query error');
      }
      const rawFeatures = Array.isArray(data?.features) ? data.features : [];
      if (!rawFeatures.length) {
        return { type: 'FeatureCollection', features: [] };
      }
      const converted = arcgisToGeoJSON({ features: rawFeatures } as any) as any;
      return {
        type: 'FeatureCollection',
        features: Array.isArray(converted?.features) ? converted.features : [],
      };
    })
    .catch(() => {
      if (agolBansGeoJsonUrl === url) {
        agolBansGeoJsonUrl = null;
        agolBansGeoJsonPromise = null;
      }
      return null;
    });

  return agolBansGeoJsonPromise;
}

/**
 * Reuses the shared AGOL active bans GeoJSON fetch and returns polygon features
 * with their CATEGORY for municipality spatial filtering.
 */
export function fetchActiveBanFeatures(
  agolBansUrl: string,
): Promise<ActiveBanFeature[] | null> {
  return fetchAgolBansFeatureCollection(agolBansUrl).then((fc) => {
    if (!fc) {
      return null;
    }
    return fc.features
      .map((feature: any) => ({
        category: feature?.properties?.CATEGORY ?? null,
        geometry: feature?.geometry,
      }))
      .filter((ban: ActiveBanFeature) => isPolygonGeometry(ban.geometry));
  });
}

/**
 * Fetches BC municipality polygons from OpenMaps WFS and caches the promise.
 * Returns `null` on request failure so callers retry next time.
 */
export function fetchMunicipalityFeatures(
  openmapsBaseUrl: string,
): Promise<MunicipalityFeature[] | null> {
  if (!openmapsBaseUrl) {
    return Promise.resolve(null);
  }
  const url = buildWfsFeatureUrl(
    openmapsBaseUrl,
    MUNICIPALITIES_TYPENAME,
    'ADMIN_AREA_NAME,SHAPE',
  );

  municipalitiesPromise ??= fetch(url)
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(resp.status)))
    .then((data) =>
      (data?.features || [])
        .map(
          (feature: any): MunicipalityFeature => ({
            type: 'Feature',
            ...(feature?.id !== undefined ? { id: feature.id } : {}),
            properties: feature?.properties || {},
            geometry: feature?.geometry,
          }),
        )
        .filter((muni: MunicipalityFeature) => isPolygonGeometry(muni.geometry)),
    )
    .catch(() => {
      municipalitiesPromise = null;
      return null;
    });

  return municipalitiesPromise;
}
