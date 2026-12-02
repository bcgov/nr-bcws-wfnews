import * as turf from '@turf/turf';

export const ACTIVE_BANS_TYPENAME =
  'pub:WHSE_LAND_AND_NATURAL_RESOURCE.PROT_BANS_AND_PROHIBITIONS_SP';

const DEFAULT_BUFFER_KM = 10;
const DEFAULT_MAX_CQL_LENGTH = 1500;
const SIMPLIFY_TOLERANCES = [0.05, 0.12, 0.25, 0.5];

export interface ActiveBanFeature {
  category: string | null;
  geometry: any;
}

function isPolygonGeometry(geometry: any): boolean {
  return (
    !!geometry &&
    (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') &&
    Array.isArray(geometry.coordinates)
  );
}

function envelopeRing(geometryOrCollection: any, bufferKm: number): number[][] | null {
  try {
    const box = turf.bboxPolygon(turf.bbox(geometryOrCollection));
    const padded =
      bufferKm > 0
        ? turf.buffer(box, bufferKm, { units: 'kilometers', steps: 2 })
        : box;
    return turf.truncate(turf.bboxPolygon(turf.bbox((padded || box) as any)), {
      precision: 2,
    }).geometry.coordinates[0];
  } catch {
    return null;
  }
}

function mergePolygons(geometries: any[]): any[] {
  const pre = geometries.map((geom) => {
    const feature = turf.feature(geom);
    try {
      return turf.simplify(feature, { tolerance: 0.05, highQuality: false });
    } catch {
      return feature;
    }
  });
  if (pre.length <= 1) {
    return pre;
  }
  try {
    const merged = turf.union(turf.featureCollection(pre) as any);
    return merged ? [merged] : pre;
  } catch {
    return pre;
  }
}

function banRings(feature: any, bufferKm: number, tolerance: number): number[][][] {
  try {
    const simp = turf.simplify(feature, { tolerance, highQuality: false });
    // Buffer outward after simplifying so coarse tolerances never clip border municipalities.
    const padKm = bufferKm + Math.ceil(tolerance * 111);
    const buf =
      padKm > 0
        ? turf.buffer(simp, padKm, { units: 'kilometers', steps: 1 })
        : simp;
    const clean = turf.cleanCoords(turf.truncate((buf || simp) as any, { precision: 2 }));
    const geom: any = clean?.geometry;
    const candidates =
      geom?.type === 'Polygon'
        ? [geom.coordinates?.[0]]
        : geom?.type === 'MultiPolygon' && Array.isArray(geom.coordinates)
        ? geom.coordinates.map((poly: any) => poly?.[0])
        : [];
    const rings = candidates.filter((ring: any) => Array.isArray(ring) && ring.length >= 4);
    if (rings.length > 0) {
      return rings;
    }
  } catch {
    // Fall back to buffered envelope if simplification or cleanCoords collapses a ring.
  }
  const fallback = envelopeRing(feature, bufferKm);
  return fallback ? [fallback] : [];
}

function toCql(rings: number[][][]): string | null {
  if (!rings.length) {
    return null;
  }
  const ringText = (ring: number[][]) =>
    `(${ring.map(([lon, lat]) => `${lon} ${lat}`).join(',')})`;

  if (rings.length === 1) {
    return `INTERSECTS(SHAPE,SRID=4326;POLYGON(${ringText(rings[0])}))`;
  }
  return `INTERSECTS(SHAPE,SRID=4326;MULTIPOLYGON(${rings
    .map((ring) => `(${ringText(ring)})`)
    .join(',')}))`;
}

/**
 * Builds a compact, WAF-safe single-predicate ECQL `INTERSECTS(SHAPE,...)` filter
 * covering the given active ban polygons buffered by `bufferKm` kilometres.
 * Returns `null` when no valid polygon geometries are provided.
 */
export function buildBanMunicipalitiesCqlFilter(
  geometries: any[],
  options: { bufferKm?: number; maxLength?: number } = {},
): string | null {
  const valid = (geometries || []).filter(isPolygonGeometry);
  if (!valid.length) {
    return null;
  }

  const bufferKm = options.bufferKm ?? DEFAULT_BUFFER_KM;
  const maxLength = options.maxLength ?? DEFAULT_MAX_CQL_LENGTH;
  const merged = mergePolygons(valid);

  for (const tolerance of SIMPLIFY_TOLERANCES) {
    const cql = toCql(merged.flatMap((feat) => banRings(feat, bufferKm, tolerance)));
    if (cql && cql.length <= maxLength) {
      return cql;
    }
  }

  const combinedBox = envelopeRing(
    turf.featureCollection(valid.map((geom) => turf.feature(geom))),
    bufferKm,
  );
  return combinedBox ? toCql([combinedBox]) : null;
}

let activeBansPromise: Promise<ActiveBanFeature[] | null> | null = null;

export function clearActiveBanFeaturesCache(): void {
  activeBansPromise = null;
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
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.1.0',
    request: 'GetFeature',
    srsName: 'EPSG:4326',
    typename: ACTIVE_BANS_TYPENAME,
    outputformat: 'application/json',
    propertyName: 'CATEGORY,SHAPE',
  });
  const url =
    openmapsBaseUrl + (openmapsBaseUrl.includes('?') ? '&' : '?') + params;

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
