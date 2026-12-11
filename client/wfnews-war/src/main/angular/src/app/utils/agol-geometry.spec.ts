import * as turf from '@turf/turf';
import {
  repairFlattenedMultiPolygonGeometry,
  repairFlattenedMultiPolygons,
} from './agol-geometry';

function ccwBox(minX: number, minY: number, maxX: number, maxY: number): number[][] {
  return [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
    [minX, minY],
  ];
}

function cwBox(minX: number, minY: number, maxX: number, maxY: number): number[][] {
  return [...ccwBox(minX, minY, maxX, maxY)].reverse();
}

function ringArea2(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += (x2 - x1) * (y2 + y1);
  }
  return sum;
}

describe('agol-geometry', () => {
  it('reconstructs holes from a flattened AGOL MultiPolygon and enforces RFC 7946 winding', () => {
    // AGOL f=geojson emits outer ring (even CW) and holes as separate exterior polygons.
    const flattened = {
      type: 'MultiPolygon',
      coordinates: [
        [cwBox(0, 0, 10, 10)],
        [ccwBox(1, 1, 3, 3)],
        [ccwBox(6, 6, 8, 8)],
      ],
    };

    const repaired = repairFlattenedMultiPolygonGeometry(flattened);
    expect(repaired.type).toBe('MultiPolygon');
    expect(repaired.coordinates.length).toBe(1);
    expect(repaired.coordinates[0].length).toBe(3);

    // Outer ring CCW (< 0), holes CW (> 0)
    expect(ringArea2(repaired.coordinates[0][0])).toBeLessThan(0);
    expect(ringArea2(repaired.coordinates[0][1])).toBeGreaterThan(0);
    expect(ringArea2(repaired.coordinates[0][2])).toBeGreaterThan(0);

    expect(turf.booleanPointInPolygon([2, 2], repaired)).toBe(false);
    expect(turf.booleanPointInPolygon([7, 7], repaired)).toBe(false);
    expect(turf.booleanPointInPolygon([5, 5], repaired)).toBe(true);
  });

  it('handles 3-level and 4-level nesting (outer shell -> hole -> island -> hole inside island)', () => {
    const outer = ccwBox(0, 0, 20, 20);
    const outerHole = ccwBox(2, 2, 18, 18);
    const island = ccwBox(4, 4, 16, 16);
    const islandHole = ccwBox(6, 6, 14, 14);

    const flattened = {
      type: 'MultiPolygon',
      coordinates: [[island], [outer], [islandHole], [outerHole]],
    };

    const repaired = repairFlattenedMultiPolygonGeometry(flattened);
    expect(repaired.coordinates.length).toBe(2);

    // First polygon: outer shell with outerHole
    expect(repaired.coordinates[0].length).toBe(2);
    expect(ringArea2(repaired.coordinates[0][0])).toBeLessThan(0);
    expect(ringArea2(repaired.coordinates[0][1])).toBeGreaterThan(0);

    // Second polygon: island inside hole, with its own islandHole
    expect(repaired.coordinates[1].length).toBe(2);
    expect(ringArea2(repaired.coordinates[1][0])).toBeLessThan(0);
    expect(ringArea2(repaired.coordinates[1][1])).toBeGreaterThan(0);

    expect(turf.booleanPointInPolygon([1, 1], repaired)).toBe(true);
    expect(turf.booleanPointInPolygon([3, 3], repaired)).toBe(false);
    expect(turf.booleanPointInPolygon([5, 5], repaired)).toBe(true);
    expect(turf.booleanPointInPolygon([10, 10], repaired)).toBe(false);
  });

  it('handles concave C-shaped rings and adjacent holes sharing an edge without misnesting', () => {
    // C-shaped outer ring whose bbox center (5, 5) lies inside the mouth of the C (missing area),
    // plus an inner island inside the mouth? Wait: test a C-shaped hole inside an outer box,
    // and two adjacent holes sharing the x=5 vertical edge.
    const outer = ccwBox(0, 0, 12, 10);
    const concaveCShapeHole = [
      [1, 1],
      [6, 1],
      [6, 3],
      [3, 3],
      [3, 7],
      [6, 7],
      [6, 9],
      [1, 9],
      [1, 1],
    ];
    // Adjacent hole sharing part of the x=6 boundary
    const adjacentHole = ccwBox(6, 1, 9, 9);

    const flattened = {
      type: 'MultiPolygon',
      coordinates: [[outer], [concaveCShapeHole], [adjacentHole]],
    };

    const repaired = repairFlattenedMultiPolygonGeometry(flattened);
    expect(repaired.coordinates.length).toBe(1);
    expect(repaired.coordinates[0].length).toBe(3);

    expect(turf.booleanPointInPolygon([2, 5], repaired)).toBe(false);
    expect(turf.booleanPointInPolygon([7.5, 5], repaired)).toBe(false);
    expect(turf.booleanPointInPolygon([4.5, 5], repaired)).toBe(true);
    expect(turf.booleanPointInPolygon([11, 5], repaired)).toBe(true);
  });

  it('returns already-valid MultiPolygons (disjoint and valid island-in-hole) untouched and is idempotent', () => {
    const disjoint = {
      type: 'MultiPolygon',
      coordinates: [[ccwBox(0, 0, 2, 2)], [ccwBox(5, 5, 7, 7)]],
    };
    expect(repairFlattenedMultiPolygonGeometry(disjoint)).toBe(disjoint);

    const validIslandInHole = {
      type: 'MultiPolygon',
      coordinates: [
        [ccwBox(0, 0, 20, 20), cwBox(2, 2, 18, 18)],
        [ccwBox(5, 5, 15, 15), cwBox(7, 7, 13, 13)],
      ],
    };
    expect(repairFlattenedMultiPolygonGeometry(validIslandInHole)).toBe(validIslandInHole);

    const repairedOnce = repairFlattenedMultiPolygonGeometry({
      type: 'MultiPolygon',
      coordinates: [[cwBox(0, 0, 10, 10)], [ccwBox(2, 2, 8, 8)]],
    });
    expect(repairFlattenedMultiPolygonGeometry(repairedOnce)).toBe(repairedOnce);
  });

  it('leaves non-MultiPolygon geometries and valid FeatureCollections unchanged', () => {
    const singlePoly = { type: 'Polygon', coordinates: [ccwBox(0, 0, 5, 5)] };
    const point = { type: 'Point', coordinates: [-120.33, 50.67] };
    expect(repairFlattenedMultiPolygonGeometry(singlePoly)).toBe(singlePoly);
    expect(repairFlattenedMultiPolygonGeometry(point)).toBe(point);
    expect(repairFlattenedMultiPolygonGeometry(null)).toBeNull();

    const cleanFc = {
      type: 'FeatureCollection' as const,
      features: [
        { type: 'Feature', properties: { OBJECTID: 1 }, geometry: singlePoly },
        { type: 'Feature', properties: { OBJECTID: 2 }, geometry: point },
      ],
    };
    expect(repairFlattenedMultiPolygons(cleanFc)).toBe(cleanFc);

    const dirtyFc = {
      type: 'FeatureCollection' as const,
      features: [
        { type: 'Feature', properties: { OBJECTID: 1 }, geometry: singlePoly },
        {
          type: 'Feature',
          properties: { OBJECTID: 2 },
          geometry: {
            type: 'MultiPolygon',
            coordinates: [[ccwBox(0, 0, 10, 10)], [cwBox(2, 2, 4, 4)]],
          },
        },
      ],
    };
    const fixedFc = repairFlattenedMultiPolygons(dirtyFc);
    expect(fixedFc).not.toBe(dirtyFc);
    expect(fixedFc.features[0]).toBe(dirtyFc.features[0]);
    expect(fixedFc.features[1].geometry.coordinates).toEqual([
      [ccwBox(0, 0, 10, 10), cwBox(2, 2, 4, 4)],
    ]);
  });
});
