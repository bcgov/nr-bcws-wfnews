import { displayItemTitle, getActiveMap, hasOwn } from '@app/utils';
import * as turf from '@turf/turf';

export const BAN_LAYER_IDS = [
  'bans-and-prohibitions-cat1',
  'bans-and-prohibitions-cat2',
  'bans-and-prohibitions-cat3',
];
export const BANS_MUNICIPALITIES_LAYER_ID = 'bans-and-prohibitions-municipalities';

// A fire perimeter lists with the fires, so one fire shows one row.
export const WILDFIRE_LAYER_IDS = [
  'active-wildfires-fire-of-note',
  'active-wildfires-out-of-control',
  'active-wildfires-holding',
  'active-wildfires-under-control',
  'fire-perimeters',
  'active-wildfires-out',
];

/** The identify results of one map click, grouped as the result lists show them. */
export interface IdentifyResults {
  wildfires: any[];
  evacs: any[];
  areaRestrictions: any[];
  bansAndProhibitions: any[];
  dangerRatings: any[];
  roadEvents: any[];
  closedRecreationSites: any[];
  protectedLandsAccessRestrictions: any[];
  regionalDistricts: any[];
  municipalities: any[];
  firstNationsTreatyLand: any[];
  indianReserves: any[];
  weatherStations: any[];
}

export function groupIdentifyResults(items: any[]): IdentifyResults {
  const on = (...layerIds: string[]) => items.filter((item) => layerIds.includes(item.layerId));
  return {
    wildfires: on(...WILDFIRE_LAYER_IDS),
    evacs: on('evacuation-orders-and-alerts-wms'),
    areaRestrictions: on('area-restrictions'),
    bansAndProhibitions: on(...BAN_LAYER_IDS, BANS_MUNICIPALITIES_LAYER_ID),
    dangerRatings: on('danger-rating'),
    roadEvents: on('drive-bc-active-events'),
    closedRecreationSites: on('closed-recreation-sites'),
    protectedLandsAccessRestrictions: on('protected-lands-access-restrictions'),
    regionalDistricts: on('abms-regional-districts'),
    municipalities: on('abms-municipalities'),
    firstNationsTreatyLand: on('fnt-treaty-land'),
    indianReserves: on('clab-indian-reserves'),
    weatherStations: on('weather-stations'),
  };
}

export const LOCAL_AUTHORITY_LAYER_IDS = ['abms-regional-districts', 'clab-indian-reserves', 'abms-municipalities', 'fnt-treaty-land'];

export type IdentifyKind =
  | 'wildfire' | 'evacuation' | 'area-restriction' | 'ban' | 'ban-municipality' | 'danger-rating' | 'closed-recreation-site'
  | 'road-event' | 'protected-land' | 'local-authority' | 'weather-station';

/** The card an identify result opens. A wildfire from the wildfire list has no layer, only its incident fields. */
export function identifyKind(item: any): IdentifyKind | null {
  const layerId: string = item?.layerId ?? '';
  if (WILDFIRE_LAYER_IDS.includes(layerId) || (!layerId && item?.incidentNumberLabel)) {
    return 'wildfire';
  }
  if (layerId === BANS_MUNICIPALITIES_LAYER_ID) {
    return 'ban-municipality';
  }
  if (layerId.includes('bans-and-prohibitions')) {
    return 'ban';
  }
  if (LOCAL_AUTHORITY_LAYER_IDS.includes(layerId)) {
    return 'local-authority';
  }
  const kinds: Record<string, IdentifyKind> = {
    'evacuation-orders-and-alerts-wms': 'evacuation',
    'area-restrictions': 'area-restriction',
    'danger-rating': 'danger-rating',
    'closed-recreation-sites': 'closed-recreation-site',
    'drive-bc-active-events': 'road-event',
    'protected-lands-access-restrictions': 'protected-land',
    'weather-stations': 'weather-station',
  };
  return kinds[layerId] ?? null;
}

const KIND_TITLES: Partial<Record<IdentifyKind, string>> = {
  'area-restriction': 'Area Restrictions',
  ban: 'Fire Prohibitions',
  'ban-municipality': 'Fire Prohibitions',
  'danger-rating': 'Wildfire Danger Rating',
  'closed-recreation-site': 'Closed Recreational Sites',
  'road-event': 'Road Events',
  'protected-land': 'Protected Lands',
  'local-authority': 'Local Authorities',
  'weather-station': 'Active Weather Stations',
};

/** The title bar of an open result. */
export function identifyTitle(item: any): string {
  const kind = identifyKind(item);
  if (kind === 'wildfire') {
    return displayItemTitle(item);
  }
  if (kind === 'evacuation') {
    return `Evacuation ${item.properties.ORDER_ALERT_STATUS}`;
  }
  return KIND_TITLES[kind] ?? '';
}

export function displayWildfireName(wildfire: any): string {
  if (wildfire.layerId === 'fire-perimeters') {
    return wildfire.properties.FIRE_NUMBER + ' Wildfire';
  }
  if (wildfire.properties.incident_name) {
    return wildfire.properties.incident_name + ' (' + wildfire.properties.incident_number_label + ')';
  }
  return wildfire.properties.incident_number_label + ' Wildfire';
}

/** The fire layer whose stage icon a perimeter with this status uses. */
export function firePerimeterStatusLayer(status: string): string | undefined {
  switch (status) {
    case 'Out of Control':
      return 'active-wildfires-out-of-control';
    case 'Being Held':
      return 'active-wildfires-holding';
    case 'Under Control':
      return 'active-wildfires-under-control';
    case 'Out':
      return 'bcws-activefires-publicview-inactive';
  }
}

// The incident marker is not cleared here: clearMarker keeps it on the calling component.
export function clearIdentifyOnMap() {
  // Passing no geometry empties the acetate.
  getActiveMap().showFeature('area-highlight');
  const map = window['SMK']?.MAP?.[1];
  if (map) {
    map.$viewer.identified.clear();
    map.$sidepanel.setExpand(0);
  }
}

export function formatFireCentreName(name?: string | null): string | null {
  const trimmed = name?.trim();
  if (!trimmed) {
    return null;
  }
  return /fire centre$/i.test(trimmed) ? trimmed : `${trimmed} Fire Centre`;
}

function isPointInPolygonFeature(clickPoint: ReturnType<typeof turf.point>, feature: any): boolean {
  const geometry = feature?.geometry;
  if (
    !geometry ||
    (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') ||
    !Array.isArray(geometry.coordinates)
  ) {
    return false;
  }
  try {
    return turf.booleanPointInPolygon(clickPoint, feature);
  } catch {
    return false;
  }
}

/**
 * Verifies identified `bans-and-prohibitions-municipalities` polygons contain
 * the tapped point, drops non-containing polygons, and when inside a
 * municipality removes Category 1/2/3 ban results at that location while
 * carrying forward `FIRE_CENTRE_NAME` if present on a removed ban.
 */
export function filterMunicipalityBanFeatureSet(
  featureSet: Record<string, any>,
  point?: { longitude: number | string; latitude: number | string } | null,
): { matchedMunicipalities: any[]; fireCentreName: string | null } {
  if (!featureSet) {
    return { matchedMunicipalities: [], fireCentreName: null };
  }

  const municipalityKeys = Object.keys(featureSet).filter(
    (fid) => hasOwn(featureSet, fid) && featureSet[fid]?.layerId === BANS_MUNICIPALITIES_LAYER_ID,
  );
  if (!municipalityKeys.length) {
    return { matchedMunicipalities: [], fireCentreName: null };
  }

  const lon = Number(point?.longitude);
  const lat = Number(point?.latitude);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    municipalityKeys.forEach((fid) => delete featureSet[fid]);
    return { matchedMunicipalities: [], fireCentreName: null };
  }

  const clickPoint = turf.point([lon, lat]);
  const insideKeys: string[] = [];
  for (const fid of municipalityKeys) {
    if (isPointInPolygonFeature(clickPoint, featureSet[fid])) {
      insideKeys.push(fid);
    } else {
      delete featureSet[fid];
    }
  }

  if (!insideKeys.length) {
    return { matchedMunicipalities: [], fireCentreName: null };
  }

  let fireCentreName: string | null = null;
  for (const fid of Object.keys(featureSet)) {
    if (!hasOwn(featureSet, fid)) {
      continue;
    }
    const feature = featureSet[fid];
    if (BAN_LAYER_IDS.includes(feature?.layerId)) {
      if (
        !fireCentreName &&
        feature?.properties?.FIRE_CENTRE_NAME &&
        isPointInPolygonFeature(clickPoint, feature)
      ) {
        fireCentreName = feature.properties.FIRE_CENTRE_NAME;
      }
      delete featureSet[fid];
    }
  }

  if (fireCentreName) {
    for (const fid of insideKeys) {
      featureSet[fid].properties = {
        ...featureSet[fid].properties,
        FIRE_CENTRE_NAME: fireCentreName,
      };
    }
  }

  return {
    matchedMunicipalities: insideKeys.map((fid) => featureSet[fid]),
    fireCentreName,
  };
}
