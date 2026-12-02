import { UntypedFormControl } from '@angular/forms';
import { Preferences } from '@capacitor/preferences';
import { clearActiveBanFeaturesCache } from '@app/utils/prohibition-categories';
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

  beforeEach(() => clearActiveBanFeaturesCache());
  afterEach(() => clearActiveBanFeaturesCache());

  it('syncs bans-and-prohibitions-municipalities with cat1/2/3 visibility without touching abms-municipalities', async () => {
    spyOn(window, 'fetch').and.returnValue(
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            features: [
              {
                properties: { CATEGORY: 'Category 2' },
                geometry: { type: 'Polygon', coordinates: [BAN_RING] },
              },
            ],
          }),
      }) as any,
    );

    const visible: Record<string, boolean> = {};
    let onVisibilityChanged: (() => void) | undefined;
    const setItemVisible = jasmine
      .createSpy('setItemVisible')
      .and.callFake((id: string, value: boolean) => {
        visible[id] = value;
      });
    const muniLayer = {
      config: { serviceUrl: 'https://openmaps.test/wms', params: {} as Record<string, any> },
      setParams: jasmine.createSpy('setParams').and.callFake((p: Record<string, any>) => {
        muniLayer.config.params = { ...muniLayer.config.params, ...p };
      }),
    };
    const smk = {
      $viewer: {
        changedLayerVisibility: (cb: () => void) => {
          onVisibilityChanged = cb;
        },
        layerId: { 'bans-and-prohibitions-municipalities': muniLayer },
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

    // Turning on cat2 sets cql_filter and enables bans-and-prohibitions-municipalities
    visible['bans-and-prohibitions-cat2'] = true;
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(setItemVisible).toHaveBeenCalledTimes(1);
    expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', true);
    expect(muniLayer.config.params.cql_filter).toMatch(/^INTERSECTS\(SHAPE,SRID=4326;POLYGON\(/);
    expect(visible['abms-municipalities']).toBeUndefined();

    // Firing again while already in sync does not call setItemVisible or setParams again
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(setItemVisible).toHaveBeenCalledTimes(1);
    expect(muniLayer.setParams).toHaveBeenCalledTimes(1);

    // Turning off cat2 disables bans-and-prohibitions-municipalities
    visible['bans-and-prohibitions-cat2'] = false;
    onVisibilityChanged();
    await new Promise((r) => setTimeout(r));
    expect(setItemVisible).toHaveBeenCalledTimes(2);
    expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-municipalities', false);
  });
});
