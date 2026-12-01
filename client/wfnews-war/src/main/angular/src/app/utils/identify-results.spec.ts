import {
  BANS_MUNICIPALITIES_LAYER_ID,
  displayWildfireName,
  filterMunicipalityBanFeatureSet,
  firePerimeterStatusLayer,
  formatFireCentreName,
  groupIdentifyResults,
  identifyKind,
  identifyTitle,
} from './identify-results';

const item = (layerId: string, properties: any = {}) => ({ layerId, properties });

describe('identify-results', () => {
  describe('groupIdentifyResults', () => {
    it('lists a fire perimeter with the fires', () => {
      const fire = item('active-wildfires-holding');
      const perimeter = item('fire-perimeters');
      expect(groupIdentifyResults([fire, perimeter]).wildfires).toEqual([fire, perimeter]);
    });

    it('puts the three ban categories and bans-and-prohibitions-municipalities in one group', () => {
      const bans = [
        'bans-and-prohibitions-cat1',
        'bans-and-prohibitions-cat2',
        'bans-and-prohibitions-cat3',
        BANS_MUNICIPALITIES_LAYER_ID,
      ].map((id) => item(id));
      expect(groupIdentifyResults(bans).bansAndProhibitions).toEqual(bans);
    });

    it('keeps each item in its own group only', () => {
      const evac = item('evacuation-orders-and-alerts-wms');
      const station = item('weather-stations');
      const results = groupIdentifyResults([evac, station]);
      expect(results.evacs).toEqual([evac]);
      expect(results.weatherStations).toEqual([station]);
      expect(results.wildfires).toEqual([]);
      expect(results.dangerRatings).toEqual([]);
    });

    it('drops a layer that no list shows', () => {
      const results = groupIdentifyResults([item('unknown-layer')]);
      expect(Object.values(results).every((group) => group.length === 0)).toBe(true);
    });
  });

  describe('displayWildfireName', () => {
    it('names a perimeter by its fire number', () => {
      expect(displayWildfireName(item('fire-perimeters', { FIRE_NUMBER: 'C40983' }))).toBe('C40983 Wildfire');
    });

    it('names a fire by its name and number', () => {
      const fire = item('active-wildfires-holding', { incident_name: 'Ross Moore Lake', incident_number_label: 'K20637' });
      expect(displayWildfireName(fire)).toBe('Ross Moore Lake (K20637)');
    });

    it('names a fire with no name by its number', () => {
      expect(displayWildfireName(item('active-wildfires-holding', { incident_number_label: 'K20637' }))).toBe('K20637 Wildfire');
    });
  });

  describe('identifyKind', () => {
    it('opens a fire and its perimeter as a wildfire', () => {
      expect(identifyKind(item('active-wildfires-holding'))).toBe('wildfire');
      expect(identifyKind(item('fire-perimeters'))).toBe('wildfire');
    });

    it('opens an incident from the wildfire list, which has no layer, as a wildfire', () => {
      expect(identifyKind({ incidentNumberLabel: 'K20637', fireYear: 2026 })).toBe('wildfire');
    });

    it('puts every ban category and local authority in one kind, and bans-and-prohibitions-municipalities in ban-municipality', () => {
      expect(identifyKind(item('bans-and-prohibitions-cat3'))).toBe('ban');
      expect(identifyKind(item(BANS_MUNICIPALITIES_LAYER_ID))).toBe('ban-municipality');
      expect(identifyKind(item('fnt-treaty-land'))).toBe('local-authority');
    });

    it('has no kind for an unknown layer', () => {
      expect(identifyKind(item('unknown-layer'))).toBeNull();
    });
  });

  describe('identifyTitle', () => {
    it('names an evacuation by its status and other results by their kind', () => {
      expect(identifyTitle(item('evacuation-orders-and-alerts-wms', { ORDER_ALERT_STATUS: 'Order' }))).toBe('Evacuation Order');
      expect(identifyTitle(item('bans-and-prohibitions-cat1'))).toBe('Fire Prohibitions');
      expect(identifyTitle(item(BANS_MUNICIPALITIES_LAYER_ID))).toBe('Fire Prohibitions');
      expect(identifyTitle(item('active-wildfires-fire-of-note'))).toBe('Wildfire of Note');
      expect(identifyTitle(item('unknown-layer'))).toBe('');
    });
  });

  describe('firePerimeterStatusLayer', () => {
    it('gives the fire layer of each perimeter status', () => {
      expect(firePerimeterStatusLayer('Out of Control')).toBe('active-wildfires-out-of-control');
      expect(firePerimeterStatusLayer('Being Held')).toBe('active-wildfires-holding');
      expect(firePerimeterStatusLayer('Under Control')).toBe('active-wildfires-under-control');
      expect(firePerimeterStatusLayer('Out')).toBe('bcws-activefires-publicview-inactive');
      expect(firePerimeterStatusLayer('Unknown')).toBeUndefined();
    });
  });

  describe('formatFireCentreName', () => {
    it('formats fire centre names consistently without duplicating the suffix', () => {
      expect(formatFireCentreName('Kamloops')).toBe('Kamloops Fire Centre');
      expect(formatFireCentreName('Kamloops Fire Centre')).toBe('Kamloops Fire Centre');
      expect(formatFireCentreName('  ')).toBeNull();
      expect(formatFireCentreName(null)).toBeNull();
    });
  });

  describe('filterMunicipalityBanFeatureSet', () => {
    const KELOWNA_RING = [
      [-119.6, 49.8],
      [-119.3, 49.8],
      [-119.3, 50.0],
      [-119.6, 50.0],
      [-119.6, 49.8],
    ];
    const WEST_KELOWNA_RING = [
      [-119.8, 49.8],
      [-119.65, 49.8],
      [-119.65, 50.0],
      [-119.8, 50.0],
      [-119.8, 49.8],
    ];
    const municipality = (name: string, coordinates: any, type: 'Polygon' | 'MultiPolygon' = 'Polygon') => ({
      type: 'Feature',
      layerId: BANS_MUNICIPALITIES_LAYER_ID,
      properties: { ADMIN_AREA_NAME: name },
      geometry: { type, coordinates },
    });

    const ban = (layerId: string, fireCentreName: string, coordinates: any = [KELOWNA_RING]) => ({
      type: 'Feature',
      layerId,
      properties: { FIRE_CENTRE_NAME: fireCentreName },
      geometry: { type: 'Polygon', coordinates },
    });

    it('removes Category 1/2/3 bans, transfers FIRE_CENTRE_NAME, drops non-containing municipalities, and keeps other layers when inside a municipality', () => {
      const featureSet: Record<string, any> = {
        muniInside: municipality('City of Kelowna', [KELOWNA_RING]),
        muniNeighbor: municipality('City of West Kelowna', [WEST_KELOWNA_RING]),
        cat1: ban('bans-and-prohibitions-cat1', 'Kamloops'),
        cat2: ban('bans-and-prohibitions-cat2', 'Kamloops'),
        cat3: ban('bans-and-prohibitions-cat3', 'Kamloops'),
        wildfire: item('active-wildfires-holding'),
        station: item('weather-stations'),
        standardMuni: item('abms-municipalities'),
      };

      const result = filterMunicipalityBanFeatureSet(featureSet, {
        longitude: -119.45,
        latitude: 49.9,
      });

      expect(result.matchedMunicipalities.length).toBe(1);
      expect(result.matchedMunicipalities[0].properties.ADMIN_AREA_NAME).toBe('City of Kelowna');
      expect(result.matchedMunicipalities[0].properties.FIRE_CENTRE_NAME).toBe('Kamloops');
      expect(result.fireCentreName).toBe('Kamloops');

      expect(Object.keys(featureSet)).toEqual(['muniInside', 'wildfire', 'station', 'standardMuni']);
    });

    it('takes FIRE_CENTRE_NAME only from a ban polygon containing the clicked point', () => {
      const featureSet: Record<string, any> = {
        muniInside: municipality('City of Kelowna', [KELOWNA_RING]),
        neighborBan: ban('bans-and-prohibitions-cat1', 'Coastal', [WEST_KELOWNA_RING]),
        localBan: ban('bans-and-prohibitions-cat2', 'Kamloops', [KELOWNA_RING]),
      };

      const result = filterMunicipalityBanFeatureSet(featureSet, {
        longitude: -119.45,
        latitude: 49.9,
      });

      expect(result.fireCentreName).toBe('Kamloops');
      expect(result.matchedMunicipalities[0].properties.FIRE_CENTRE_NAME).toBe('Kamloops');
      expect(Object.keys(featureSet)).toEqual(['muniInside']);
    });

    it('returns null fireCentreName when only a non-containing neighbor ban is present', () => {
      const featureSet: Record<string, any> = {
        muniInside: municipality('City of Kelowna', [KELOWNA_RING]),
        neighborBan: ban('bans-and-prohibitions-cat1', 'Coastal', [WEST_KELOWNA_RING]),
      };

      const result = filterMunicipalityBanFeatureSet(featureSet, {
        longitude: -119.45,
        latitude: 49.9,
      });

      expect(result.fireCentreName).toBeNull();
      expect(result.matchedMunicipalities[0].properties.FIRE_CENTRE_NAME).toBeUndefined();
      expect(Object.keys(featureSet)).toEqual(['muniInside']);
    });

    it('drops municipality features and preserves bans when point is outside the polygon', () => {
      const featureSet: Record<string, any> = {
        muniNear: municipality('City of Kelowna', [KELOWNA_RING]),
        cat2: item('bans-and-prohibitions-cat2', { FIRE_CENTRE_NAME: 'Kamloops' }),
      };

      const result = filterMunicipalityBanFeatureSet(featureSet, {
        longitude: -119.62,
        latitude: 49.9,
      });

      expect(result).toEqual({ matchedMunicipalities: [], fireCentreName: null });
      expect(Object.keys(featureSet)).toEqual(['cat2']);
    });

    it('handles MultiPolygon municipality geometries', () => {
      const featureSet: Record<string, any> = {
        muni: municipality('District', [[WEST_KELOWNA_RING], [KELOWNA_RING]], 'MultiPolygon'),
        cat1: ban('bans-and-prohibitions-cat1', 'Coastal'),
      };

      const result = filterMunicipalityBanFeatureSet(featureSet, {
        longitude: -119.45,
        latitude: 49.9,
      });

      expect(result.matchedMunicipalities.length).toBe(1);
      expect(result.fireCentreName).toBe('Coastal');
      expect(featureSet.cat1).toBeUndefined();
    });
  });
});
