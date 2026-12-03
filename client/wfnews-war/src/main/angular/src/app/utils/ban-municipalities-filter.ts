import * as turf from '@turf/turf';

export const ACTIVE_BANS_TYPENAME =
  'pub:WHSE_LAND_AND_NATURAL_RESOURCE.PROT_BANS_AND_PROHIBITIONS_SP';
export const MUNICIPALITIES_TYPENAME =
  'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP';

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

function prepareForIntersect(geometry: any): PreparedGeometry {
  const cached = preparedCache.get(geometry);
  if (cached) {
    return cached;
  }

  const feature = turf.feature(geometry);
  const bbox = turf.bbox(feature);
  let prepared = feature;

  if (countVertices(geometry.coordinates) > SIMPLIFY_VERTEX_THRESHOLD) {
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

let activeBansPromise: Promise<ActiveBanFeature[] | null> | null = null;
let municipalitiesPromise: Promise<MunicipalityFeature[] | null> | null = null;

export function clearBanMunicipalitiesCache(): void {
  activeBansPromise = null;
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

/**
 * Fetches active ban polygons from OpenMaps WFS and caches the promise.
 * Returns `null` on request failure so callers retry next time.
 */
export function fetchActiveBanFeatures(
  openmapsBaseUrl: string,
): Promise<ActiveBanFeature[] | null> {
  if (!openmapsBaseUrl) {
    return Promise.resolve(null);
  }
  const url = buildWfsFeatureUrl(
    openmapsBaseUrl,
    ACTIVE_BANS_TYPENAME,
    'CATEGORY,SHAPE',
  );

  activeBansPromise ??= fetch(url)
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(resp.status)))
    .then((data) =>
      (data?.features || [])
        .map((feature: any) => ({
          category: feature?.properties?.CATEGORY ?? null,
          geometry: feature?.geometry,
        }))
        .filter((ban: ActiveBanFeature) => isPolygonGeometry(ban.geometry)),
    )
    .catch(() => {
      activeBansPromise = null;
      return null;
    });

  return activeBansPromise;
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
