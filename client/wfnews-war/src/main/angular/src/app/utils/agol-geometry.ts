type Coord = number[];
type Ring = Coord[];
type PolygonCoords = Ring[];
type BBox = [number, number, number, number];

function ringSignedArea2(ring: Ring): number {
  const n = ring.length;
  if (n < 3) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    sum += (x2 - x1) * (y2 + y1);
  }
  return sum;
}

function ringBbox(ring: Ring): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

function bboxContainsPoint(bbox: BBox, point: [number, number]): boolean {
  return (
    point[0] >= bbox[0] &&
    point[0] <= bbox[2] &&
    point[1] >= bbox[1] &&
    point[1] <= bbox[3]
  );
}

function pointInRing(point: [number, number], ring: Ring): boolean {
  const [px, py] = point;
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygonCoords(
  point: [number, number],
  polyCoords: PolygonCoords,
): boolean {
  if (!polyCoords.length || !pointInRing(point, polyCoords[0])) {
    return false;
  }
  for (let i = 1; i < polyCoords.length; i++) {
    if (pointInRing(point, polyCoords[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Finds a point guaranteed to lie strictly inside `ring` by casting horizontal
 * scanlines midway between sorted unique vertex Y coordinates and picking the
 * midpoint of the widest interior span.
 */
function interiorPointOfRing(ring: Ring): [number, number] | null {
  const n = ring.length;
  if (n < 3) {
    return null;
  }

  const ys = Array.from(new Set(ring.map((coord) => coord[1]))).sort(
    (a, b) => a - b,
  );
  if (ys.length < 2) {
    return null;
  }

  const centerY = (ys[0] + ys[ys.length - 1]) / 2;
  const candidateYs: number[] = [];
  for (let k = 0; k < ys.length - 1; k++) {
    candidateYs.push((ys[k] + ys[k + 1]) / 2);
  }
  candidateYs.sort((a, b) => Math.abs(a - centerY) - Math.abs(b - centerY));

  for (const y of candidateYs) {
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % n];
      if ((y1 < y && y2 > y) || (y2 < y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    if (xs.length < 2) {
      continue;
    }
    xs.sort((a, b) => a - b);

    let widestSpan = 0;
    let bestMidX = 0;
    for (let m = 0; m + 1 < xs.length; m += 2) {
      const span = xs[m + 1] - xs[m];
      if (span > widestSpan) {
        widestSpan = span;
        bestMidX = (xs[m] + xs[m + 1]) / 2;
      }
    }
    if (widestSpan > 0) {
      return [bestMidX, y];
    }
  }

  return null;
}

function ensureWinding(ring: Ring, wantCcw: boolean): Ring {
  const area2 = ringSignedArea2(ring);
  const isCcw = area2 < 0;
  return isCcw === wantCcw ? ring : [...ring].reverse();
}

interface RingMeta {
  ring: Ring;
  absArea: number;
  bbox: BBox;
  interiorPoint: [number, number];
}

function hasNestedExteriorRings(polygons: PolygonCoords[]): boolean {
  const meta = polygons.map((poly) => {
    const outer = poly?.[0];
    if (!Array.isArray(outer) || outer.length < 4) {
      return null;
    }
    const area2 = ringSignedArea2(outer);
    const absArea = Math.abs(area2);
    const interiorPoint = absArea > 0 ? interiorPointOfRing(outer) : null;
    if (!interiorPoint) {
      return null;
    }
    return {
      poly,
      absArea,
      bbox: ringBbox(outer),
      interiorPoint,
    };
  });

  for (let i = 0; i < meta.length; i++) {
    const inner = meta[i];
    if (!inner) {
      continue;
    }
    for (let j = 0; j < meta.length; j++) {
      if (i === j) {
        continue;
      }
      const outer = meta[j];
      if (!outer || inner.absArea >= outer.absArea) {
        continue;
      }
      if (
        bboxContainsPoint(outer.bbox, inner.interiorPoint) &&
        pointInPolygonCoords(inner.interiorPoint, outer.poly)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Repairs GeoJSON `MultiPolygon` geometries exported by AGOL (`f=geojson`)
 * where interior holes have been flattened into separate outer polygons.
 * Reconstructs polygon/hole nesting via even-odd ring containment and enforces
 * RFC 7946 winding (CCW exterior, CW holes). Valid MultiPolygons (including
 * islands nested inside holes) and non-MultiPolygon geometries are returned
 * unchanged.
 */
export function repairFlattenedMultiPolygonGeometry(geometry: any): any {
  if (
    geometry?.type !== 'MultiPolygon' ||
    !Array.isArray(geometry.coordinates) ||
    geometry.coordinates.length <= 1
  ) {
    return geometry;
  }

  const polygons: PolygonCoords[] = geometry.coordinates;
  if (!hasNestedExteriorRings(polygons)) {
    return geometry;
  }

  const rings: RingMeta[] = [];
  for (const poly of polygons) {
    if (!Array.isArray(poly)) {
      continue;
    }
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 4) {
        continue;
      }
      const absArea = Math.abs(ringSignedArea2(ring));
      if (absArea <= 0) {
        continue;
      }
      const interiorPoint = interiorPointOfRing(ring);
      if (!interiorPoint) {
        continue;
      }
      rings.push({
        ring,
        absArea,
        bbox: ringBbox(ring),
        interiorPoint,
      });
    }
  }

  if (!rings.length) {
    return geometry;
  }

  rings.sort((a, b) => b.absArea - a.absArea);

  const count = rings.length;
  const parent = new Int32Array(count).fill(-1);
  const depth = new Int32Array(count).fill(0);

  for (let i = 0; i < count; i++) {
    const pt = rings[i].interiorPoint;
    for (let p = i - 1; p >= 0; p--) {
      if (
        bboxContainsPoint(rings[p].bbox, pt) &&
        pointInRing(pt, rings[p].ring)
      ) {
        parent[i] = p;
        depth[i] = depth[p] + 1;
        break;
      }
    }
  }

  const rebuiltPolygons: PolygonCoords[] = [];
  const polygonByOuterIndex = new Map<number, PolygonCoords>();

  for (let i = 0; i < count; i++) {
    if (depth[i] % 2 === 0) {
      const poly: PolygonCoords = [ensureWinding(rings[i].ring, true)];
      polygonByOuterIndex.set(i, poly);
      rebuiltPolygons.push(poly);
    } else {
      const hostPolygon = polygonByOuterIndex.get(parent[i]);
      if (hostPolygon) {
        hostPolygon.push(ensureWinding(rings[i].ring, false));
      }
    }
  }

  return {
    ...geometry,
    coordinates: rebuiltPolygons,
  };
}

/**
 * Applies {@link repairFlattenedMultiPolygonGeometry} across all features of a
 * GeoJSON FeatureCollection, returning the original object when nothing changed.
 */
export function repairFlattenedMultiPolygons<T extends { features?: any[] }>(
  fc: T,
): T {
  if (!fc || !Array.isArray(fc.features)) {
    return fc;
  }

  let changed = false;
  const features = fc.features.map((feature) => {
    const originalGeometry = feature?.geometry;
    const repairedGeometry = repairFlattenedMultiPolygonGeometry(originalGeometry);
    if (repairedGeometry !== originalGeometry) {
      changed = true;
      return {
        ...feature,
        geometry: repairedGeometry,
      };
    }
    return feature;
  });

  return changed ? { ...fc, features } : fc;
}
