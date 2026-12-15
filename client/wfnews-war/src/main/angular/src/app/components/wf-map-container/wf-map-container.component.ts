import {
  Component,
  EventEmitter,
  Injector,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { hasOwn } from '@app/utils';
import {
  BANS_MUNICIPALITIES_LAYER_ID,
  filterMunicipalityBanFeatureSet,
} from '@app/utils/identify-results';
import { haversineDistance } from '@app/services/wfnews-map.service/util';
import { ServerDataCache } from '@app/utils/server-data-cache';
import { PointIdService } from '../../services/point-id.service';
import { WFMapService } from '../../services/wf-map.service';

let mapIndexAuto = 0;
let initPromise = Promise.resolve();

@Component({
  selector: 'wf-map-container',
  templateUrl: './wf-map-container.component.html',
  styleUrls: ['./wf-map-container.component.scss'],
})
export class WFMapContainerComponent implements OnDestroy, OnChanges {
  @Input() mapIndex = 0;
  @Input() mapConfig: Array<any>;

  @Output() mapInitialized = new EventEmitter<any>();
  @Output() toggleAccordion = new EventEmitter<any>();
  @Output() fullScreen = new EventEmitter<any>();
  @Output() selectIncidents = new EventEmitter<any>();
  @Output() identifyState = new EventEmitter<'searching' | null>();

  @ViewChild('mapContainer') mapContainer;

  private initPromise: Promise<any>; // = Promise.resolve()
  private mapIndexAuto;
  private zone: NgZone;
  // A new identify clears the results, so an older station must not be added to them.
  private identifyCount = 0;
  // A station that comes after its results were sent is too late to show.
  private sentIdentify = 0;

  constructor(
    protected wfMap: WFMapService,
    protected pointIdService: PointIdService,
    protected injector: Injector,
  ) {
    mapIndexAuto += 1;
    this.mapIndexAuto = mapIndexAuto;

    this.zone = this.injector.get(NgZone);
  }

  ngOnDestroy() {
    this.destroyMap();
  }

  ngOnChanges(changes: SimpleChanges): void {
      this.initMap();
  }

  initMap(): void {
    const self = this;
    const mapIndex = this.mapIndex || this.mapIndexAuto;
    const mapConfig = clone(this.mapConfig);

    if (!mapConfig) {
      return;
    }

    this.destroyMap();

    // initialize the map
    initPromise = initPromise
      .then(() => self.wfMap
          .createSMK({
            id: mapIndex,
            containerSel: self.mapContainer.nativeElement,
            config: mapConfig,
            toggleAccordion: self.toggleAccordion,
            fullScreen: self.fullScreen,
          })
          .then((smk) => {
            self.mapInitialized.emit(smk);

            // On this map's viewer, so each map gets only its own results.
            smk.$viewer.startedIdentify(({ location }) => {
              self.identifyCount += 1;
              if (location) {
                self.zone.run(() => self.identifyState.emit('searching'));
                // Loads alongside the identify, so the first click does not wait for it.
                stationList(smk);
              }
            });

            smk.$viewer.finishedIdentify(({ location }) => {
              // A clear also ends an identify. It has no location, and it must
              // not close the panel that made it.
              if (!location) {
                return;
              }
              self.loadStationWeather(smk);
              const pending = Promise.all([
                self.addNearestStation(smk, location),
                self.applyMunicipalityBanIdentify(smk, location),
              ]).then(() => {});
              self.addSelectedIncidentPanels(smk, pending);
            });

            return smk;
          }))
      .catch((e) => {
        console.warn(e);
      });

    this.initPromise = initPromise;
  }

  destroyMap(): void {
    if (!this.initPromise) {
      return;
    }

    this.initPromise = this.initPromise.then(function(smk) {
      if (!smk) {
        return;
      }

      smk.destroy();
    });
  }

  addSelectedIncidentPanels(smk, station: Promise<void> = Promise.resolve()) {
    const self = this;
    const identified = smk.$viewer.identified;
    const map = smk.$viewer.map;

    // SMK identifies outside the Angular zone, so an emit from here changes
    // nothing on screen unless it runs inside it.
    // A station later than STATION_WAIT_MS is left out: a second emit rebuilds the open list.
    function handleTimeout() {
      within(station, STATION_WAIT_MS).then(() => {
        self.sentIdentify = self.identifyCount;
        self.zone.run(() => {
          self.selectIncidents.emit(identified.featureSet);
        });
      });
    }

    // A zoom by the user means they moved on, so drop the panel for the old
    // point. SMK's pan to a single result also ends in zoomend, but has no
    // originalEvent.
    const cancel = (e) => {
      if (!e?.originalEvent) {
        return;
      }
      clearTimeout(delayTimer);
      map.off('zoomend', cancel);
      self.zone.run(() => self.identifyState.emit(null));
    };
    map.on('zoomend', cancel);

    const delayTimer = setTimeout(() => {
      map.off('zoomend', cancel);
      handleTimeout();
    }, 500);
  }

  // Start the weather now, so it is often ready before the user opens the
  // station. The panels show the station name until it arrives.
  loadStationWeather(smk) {
    const featureSet = smk.$viewer.identified.featureSet;
    this.zone.run(() => {
      for (const fid in featureSet) {
        if (hasOwn(featureSet, fid) && featureSet[fid].layerId === 'weather-stations') {
          this.pointIdService.loadStationWeather(featureSet[fid]);
        }
      }
    });
  }

  // When no station is under the click, the nearest one is shown, as 2.6.1 did.
  async addNearestStation(smk, location): Promise<void> {
    const viewer = smk.$viewer;
    const featureSet = viewer.identified.featureSet;
    const found = Object.keys(featureSet).some((fid) => featureSet[fid].layerId === STATION_LAYER);
    if (found || !viewer.isDisplayContextItemVisible?.(STATION_LAYER)) {
      return;
    }
    const identify = this.identifyCount;
    const stations = await stationList(smk);
    if (identify !== this.identifyCount || identify === this.sentIdentify) {
      return;
    }

    const { latitude, longitude } = location.map;
    let nearest = null;
    let best = Infinity;
    for (const s of stations) {
      const [lon, lat] = s.geometry.coordinates;
      const d = haversineDistance(latitude, lat, longitude, lon);
      if (d < best) {
        best = d;
        nearest = s;
      }
    }
    if (!nearest) {
      return;
    }

    // A copy, because the feature set and the weather write to the feature.
    const feature = { ...nearest, title: nearest.properties.STATION_NAME, _identifyPoint: location.map };
    viewer.identified.add(STATION_LAYER, [feature]);
    this.zone.run(() => this.pointIdService.loadStationWeather(feature));
  }

  async applyMunicipalityBanIdentify(smk, location): Promise<void> {
    const viewer = smk.$viewer;
    const featureSet = viewer.identified?.featureSet;
    const mapPoint = location?.map ?? location;
    const { matchedMunicipalities, fireCentreName } = filterMunicipalityBanFeatureSet(
      featureSet,
      mapPoint,
    );
    if (!matchedMunicipalities.length || fireCentreName) {
      return;
    }

    const serviceUrl = viewer.layerId?.[BANS_MUNICIPALITIES_LAYER_ID]?.config?.serviceUrl;
    if (!serviceUrl) {
      return;
    }

    const identify = this.identifyCount;
    const resolved = await fetchFireCentreName(
      serviceUrl,
      Number(mapPoint.longitude),
      Number(mapPoint.latitude),
    );
    if (identify !== this.identifyCount || identify === this.sentIdentify || !resolved) {
      return;
    }

    matchedMunicipalities.forEach((feature) => {
      feature.properties = {
        ...feature.properties,
        FIRE_CENTRE_NAME: resolved,
      };
    });
  }
}

const FIRE_CENTRE_LAYER = 'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.DRP_MOF_FIRE_CENTRES_SP';
const FIRE_CENTRE_BOX_DEG = 0.0001;

function fetchFireCentreName(serviceUrl: string, lon: number, lat: number): Promise<string | null> {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    return Promise.resolve(null);
  }
  const minLon = lon - FIRE_CENTRE_BOX_DEG;
  const maxLon = lon + FIRE_CENTRE_BOX_DEG;
  const minLat = lat - FIRE_CENTRE_BOX_DEG;
  const maxLat = lat + FIRE_CENTRE_BOX_DEG;
  const polygon = `${minLon} ${minLat},${maxLon} ${minLat},${maxLon} ${maxLat},${minLon} ${maxLat},${minLon} ${minLat}`;
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.1.0',
    request: 'GetFeature',
    srsName: 'EPSG:4326',
    typename: FIRE_CENTRE_LAYER,
    outputformat: 'application/json',
    propertyName: 'MOF_FIRE_CENTRE_NAME',
    cql_filter: `INTERSECTS(GEOMETRY,SRID=4326;POLYGON((${polygon})))`,
  });
  const url = serviceUrl + (serviceUrl.includes('?') ? '&' : '?') + params;
  return fetch(url)
    .then((resp) => (resp.ok ? resp.json() : Promise.reject(resp.status)))
    .then((data) => data?.features?.[0]?.properties?.MOF_FIRE_CENTRE_NAME ?? null)
    .catch(() => null);
}

const STATION_LAYER = 'weather-stations';
const STATION_WAIT_MS = 500;

// One list per URL for every map: the WFS request SMK sends for a WMS identify, with no area.
// Stations rarely move, so only a restart or a page refresh loads the list again.
const stationLists = new ServerDataCache<any[]>({
  maxAgeMs: Infinity,
  keepOnResume: true,
  onError: () => [],
});

function stationList(smk): Promise<any[]> {
  const cfg = smk.$viewer.layerId?.[STATION_LAYER]?.config;
  if (!cfg) {
    return Promise.resolve([]);
  }
  const params = new URLSearchParams({
    service: 'WFS',
    version: '1.1.0',
    request: 'GetFeature',
    srsName: 'EPSG:4326',
    typename: cfg.layerName,
    outputformat: 'application/json',
  });
  const url = cfg.serviceUrl + (cfg.serviceUrl.includes('?') ? '&' : '?') + params;
  return stationLists.get(url, () =>
    fetch(url)
      .then((resp) => (resp.ok ? resp.json() : Promise.reject(resp.status)))
      .then((data) => data.features || []),
  );
}

function within(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    p.catch(() => {}).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}
