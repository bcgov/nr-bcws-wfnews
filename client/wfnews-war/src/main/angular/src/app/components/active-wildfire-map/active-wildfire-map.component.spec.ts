import { UntypedFormControl } from '@angular/forms';
import { Preferences } from '@capacitor/preferences';
import {
  fetchAgolBansFeatureCollection,
  MUNICIPALITIES_TYPENAME,
} from '@app/utils/ban-municipalities-filter';
import { clearBanMunicipalitiesCache } from '@app/utils/prohibition-categories';
import { RECENT_SEARCH_STORAGE_KEY } from '@app/utils/recent-search';
import { of } from 'rxjs';
import { ActiveWildfireMapComponent } from './active-wildfire-map.component';

const POSITION = { coords: { latitude: 48.4, longitude: -123.4 } };

function deferred<T>() {
  let resolve: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// The constructor needs the whole map; the location logic needs only these.
function map(permission: string, position: Promise<any>) {
  const c: any = Object.create(ActiveWildfireMapComponent.prototype);
  Object.assign(c, {
    locationState: 'off',
    locating: false,
    destroying: new AbortController(),
    snowPlowHelper: () => {},
    searchByLocationControl: new UntypedFormControl(),
    cdr: { detectChanges: () => {} },
    permissionService: { check: () => Promise.resolve(permission) },
    permissionDialog: {
      ensure: jasmine.createSpy('ensure').and.returnValue(Promise.resolve(permission)),
    },
    locationService: {
      getGpsPositionIfPermitted: jasmine.createSpy('gps').and.returnValue(position),
      findPosition: jasmine.createSpy('find').and.returnValue(position),
    },
  });
  return c;
}

describe('ActiveWildfireMapComponent location FAB', () => {
  it('stays enabled and grey while the position is slow', async () => {
    const gps = deferred<any>();
    const c = map('granted', gps.promise);

    const refresh = c.refreshLocationState();
    await new Promise((r) => setTimeout(r));
    expect(c.locationState).toBe('finding');

    gps.resolve(undefined);
    await refresh;
    expect(c.locationState).toBe('finding');
  });

  it('is ready once a position comes back', async () => {
    const c = map('granted', Promise.resolve(POSITION));
    await c.refreshLocationState();
    expect(c.locationState).toBe('ready');
  });

  it('is off only when the permission is not granted', async () => {
    const c = map('denied', Promise.resolve(POSITION));
    await c.refreshLocationState();
    expect(c.locationState).toBe('off');
    expect(c.locationService.getGpsPositionIfPermitted).not.toHaveBeenCalled();
  });

  it('ignores a second tap while the first one waits', async () => {
    const gps = deferred<any>();
    const c = map('granted', gps.promise);

    const first = c.useMyCurrentLocation();
    await c.useMyCurrentLocation();
    expect(c.permissionDialog.ensure).toHaveBeenCalledTimes(1);

    gps.resolve(POSITION);
    await first;
    expect(c.locationService.findPosition).toHaveBeenCalledTimes(1);
    expect(c.locationState).toBe('ready');
    expect(c.clickedMyLocation).toBe(true);
  });

  it('stays grey with no position, and the next tap can ask again', async () => {
    const c = map('granted', Promise.resolve(undefined));

    await c.useMyCurrentLocation();
    expect(c.locationState).toBe('finding');
    expect(c.locating).toBe(false);
  });
});

describe('ActiveWildfireMapComponent resume', () => {
  const BANS_URL = 'https://services6.test/Bans/FeatureServer/0/';
  const start = new Date(2026, 6, 1, 12, 0, 0);
  let fetchSpy: jasmine.Spy;

  function resumable() {
    const c: any = Object.create(ActiveWildfireMapComponent.prototype);
    Object.assign(c, {
      pausedAt: null,
      refreshLocationState: jasmine.createSpy('refreshLocationState'),
      smkApi: { reloadDataLayers: jasmine.createSpy('reloadDataLayers') },
      refreshBanMunicipalities: jasmine.createSpy('refreshBanMunicipalities'),
    });
    return c;
  }

  function awayFor(c: any, ms: number) {
    jasmine.clock().mockDate(start);
    c.onPause();
    jasmine.clock().mockDate(new Date(start.getTime() + ms));
    c.onResume();
  }

  beforeEach(() => {
    clearBanMunicipalitiesCache();
    fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ features: [] }) }) as any,
    );
    jasmine.clock().install();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    clearBanMunicipalitiesCache();
  });

  it('reloads the map data and fetches the bans again after 5 minutes away', async () => {
    const c = resumable();
    await fetchAgolBansFeatureCollection(BANS_URL);

    awayFor(c, 5 * 60 * 1000);
    await fetchAgolBansFeatureCollection(BANS_URL);

    expect(c.refreshLocationState).toHaveBeenCalledTimes(1);
    expect(c.smkApi.reloadDataLayers).toHaveBeenCalledTimes(1);
    expect(c.refreshBanMunicipalities).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the map data after a short pause or a resume with no pause', () => {
    const c = resumable();

    awayFor(c, 5 * 60 * 1000 - 1);
    c.onResume();

    expect(c.refreshLocationState).toHaveBeenCalledTimes(2);
    expect(c.smkApi.reloadDataLayers).not.toHaveBeenCalled();
    expect(c.refreshBanMunicipalities).not.toHaveBeenCalled();
  });
});

describe('ActiveWildfireMapComponent onSelectLayer', () => {
  function mapForLayerSelection() {
    const c: any = Object.create(ActiveWildfireMapComponent.prototype);
    const setDisplayContextItemsVisible = jasmine.createSpy('setDisplayContextItemsVisible');
    Object.assign(c, {
      url: '',
      snowPlowHelper: () => {},
      smkApiReady: Promise.resolve(),
      smkApi: { setDisplayContextItemsVisible },
    });
    return { c, setDisplayContextItemsVisible };
  }

  beforeEach(() => {
    spyOn(Preferences, 'set').and.returnValue(Promise.resolve());
  });

  it('defers bans-and-prohibitions-municipalities visibility to active-ban sync while turning on cat1/2/3', async () => {
    const { c, setDisplayContextItemsVisible } = mapForLayerSelection();

    c.onSelectLayer('bans-and-prohibitions');
    await c.smkApiReady;

    const layers = setDisplayContextItemsVisible.calls.mostRecent().args;
    expect(layers).toContain({ itemId: 'bans-and-prohibitions-municipalities', visible: false });
    expect(layers).toContain({ itemId: 'abms-municipalities', visible: false });
    expect(layers).toContain({ itemId: 'bans-and-prohibitions-cat1', visible: true });
    expect(layers).toContain({ itemId: 'bans-and-prohibitions-cat2', visible: true });
    expect(layers).toContain({ itemId: 'bans-and-prohibitions-cat3', visible: true });
  });

  it('shows abms-municipalities without bans-and-prohibitions-municipalities on local-authorities', async () => {
    const { c, setDisplayContextItemsVisible } = mapForLayerSelection();

    c.onSelectLayer('local-authorities');
    await c.smkApiReady;

    const layers = setDisplayContextItemsVisible.calls.mostRecent().args;
    expect(layers).toContain({ itemId: 'abms-municipalities', visible: true });
    expect(layers).toContain({ itemId: 'bans-and-prohibitions-municipalities', visible: false });
  });
});

describe('ActiveWildfireMapComponent initMap bans municipalities sync', () => {
  const BAN_RING = [
    [-119.6, 49.8],
    [-119.3, 49.8],
    [-119.3, 50.0],
    [-119.6, 50.0],
    [-119.6, 49.8],
  ];

  const MUNI_RING = [
    [-119.52, 49.86],
    [-119.42, 49.86],
    [-119.42, 49.94],
    [-119.52, 49.94],
    [-119.52, 49.86],
  ];

  beforeEach(() => clearBanMunicipalitiesCache());
  afterEach(() => clearBanMunicipalitiesCache());

  it('syncs bans-and-prohibitions-municipalities with cat1/2/3 visibility without touching abms-municipalities', async () => {
    spyOn(window, 'fetch').and.callFake((url: RequestInfo | URL) => {
      const parsed = new URL(String(url));
      const features =
        parsed.origin === 'https://agol.test' &&
        parsed.pathname === '/bans/FeatureServer/0/query'
          ? [
              {
                attributes: { CATEGORY: 'Category 2' },
                geometry: { rings: [[...BAN_RING].reverse()] },
              },
            ]
          : parsed.searchParams.get('typename') === MUNICIPALITIES_TYPENAME
          ? [
              {
                type: 'Feature',
                id: 'muni-1',
                properties: { ADMIN_AREA_NAME: 'City of Kelowna' },
                geometry: { type: 'Polygon', coordinates: [MUNI_RING] },
              },
            ]
          : [];
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ features }),
      }) as any;
    });

    const visible: Record<string, boolean> = {};
    let onVisibilityChanged: (() => void) | undefined;
    const setItemVisible = jasmine
      .createSpy('setItemVisible')
      .and.callFake((id: string, value: boolean) => {
        visible[id] = value;
      });
    const muniLayer = {
      config: { serviceUrl: 'https://openmaps.test/wms' },
      load: jasmine.createSpy('load'),
      clear: jasmine.createSpy('clear'),
    };
    const smk = {
      $viewer: {
        changedLayerVisibility: (cb: () => void) => {
          onVisibilityChanged = cb;
        },
        layerId: {
          'bans-and-prohibitions-municipalities': muniLayer,
          'bans-and-prohibitions-cat1': {
            config: { serviceUrl: 'https://agol.test/bans/FeatureServer/0' },
          },
        },
        displayContext: {
          layers: {
            isItemVisible: (id: string) => Boolean(visible[id]),
            setItemVisible,
          },
        },
      },
    };

    const c: any = Object.create(ActiveWildfireMapComponent.prototype);
    Object.assign(c, {
      resolveSmkApi: () => {},
      initializeLayers: () => {},
    });

    c.initMap(smk);
    expect(onVisibilityChanged).toBeDefined();

    // Turning on cat2 loads filtered vector features and enables bans-and-prohibitions-municipalities
    visible['bans-and-prohibitions-cat2'] = true;
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(setItemVisible).toHaveBeenCalledTimes(1);
    expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', true);
    expect(muniLayer.load).toHaveBeenCalledTimes(1);
    expect(muniLayer.load.calls.mostRecent().args[0]).toEqual({
      type: 'FeatureCollection',
      features: [
        jasmine.objectContaining({
          id: 'muni-1',
          properties: { ADMIN_AREA_NAME: 'City of Kelowna' },
        }),
      ],
    });
    expect(visible['abms-municipalities']).toBeUndefined();

    // Firing again while already in sync does not call setItemVisible or load again
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(setItemVisible).toHaveBeenCalledTimes(1);
    expect(muniLayer.load).toHaveBeenCalledTimes(1);

    // Turning off cat2 clears vector layer and disables bans-and-prohibitions-municipalities
    visible['bans-and-prohibitions-cat2'] = false;
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(muniLayer.clear).toHaveBeenCalledTimes(1);
    expect(setItemVisible).toHaveBeenCalledTimes(2);
    expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', false);
  });
});

describe('ActiveWildfireMapComponent openSearchPage recent searches', () => {
  beforeEach(() => {
    localStorage.removeItem(RECENT_SEARCH_STORAGE_KEY);
  });

  afterEach(() => {
    localStorage.removeItem(RECENT_SEARCH_STORAGE_KEY);
  });

  function mapForSearch(results: any[]) {
    let idx = 0;
    const c: any = Object.create(ActiveWildfireMapComponent.prototype);
    Object.assign(c, {
      url: '',
      snowPlowHelper: () => {},
      clearSearchMarkers: () => {},
      responsiveDialog: {
        open: () => ({
          afterClosed: () => of(results[idx++]),
        }),
      },
      mapConfigService: {
        getMapConfig: () => new Promise(() => {}),
      },
    });
    return c;
  }

  it('does not store duplicates when selecting the same address or incident multiple times', () => {
    const firstAddress = {
      id: [-123.36, 48.42],
      type: 'address',
      title: '123 Main St',
      subtitle: 'Victoria',
      distance: '4',
      relevance: 1,
      location: [-123.36, 48.42],
    };
    const firstIncident = {
      id: 'K20637',
      type: 'incident',
      title: 'Ross Moore Lake (K20637)',
      subtitle: 'Kamloops Fire Centre',
      distance: '12',
      relevance: 4,
      location: [-120.3, 50.5],
    };
    const sameAddressAgain = {
      id: [-123.36, 48.42],
      type: 'address',
      title: '123 Main St',
      subtitle: 'Victoria',
      distance: '7',
      relevance: 4,
      location: [-123.36, 48.42],
    };
    const sameIncidentAgain = {
      id: 'K20637',
      type: 'incident',
      title: 'Ross Moore Lake (K20637)',
      subtitle: 'Kamloops Fire Centre',
      distance: '15',
      relevance: 1,
      location: [-120.3, 50.5],
    };

    const c = mapForSearch([
      firstAddress,
      firstIncident,
      sameAddressAgain,
      sameIncidentAgain,
    ]);

    c.openSearchPage();
    c.openSearchPage();
    c.openSearchPage();
    c.openSearchPage();

    const stored = JSON.parse(localStorage.getItem(RECENT_SEARCH_STORAGE_KEY));
    expect(stored.length).toBe(2);
    expect(stored.map((item: any) => `${item.type}:${item.title}`)).toEqual([
      'incident:Ross Moore Lake (K20637)',
      'address:123 Main St',
    ]);
    expect(stored[0].distance).toBe('15');
    expect(stored[1].distance).toBe('7');
  });
});
