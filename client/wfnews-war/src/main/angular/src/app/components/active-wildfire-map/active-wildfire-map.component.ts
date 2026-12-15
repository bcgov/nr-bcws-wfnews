import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
} from "@angular/core";
import { UntypedFormControl } from "@angular/forms";
import { MatAutocompleteTrigger } from "@angular/material/autocomplete";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { ActivatedRoute, ParamMap, Router } from "@angular/router";
import { noticeDialogConfig } from "@app/components/common/notice-dialog/notice-dialog.component";
import { PERMISSION_DIALOG } from "@app/components/common/permission-dialog/permission.constants";
import { PermissionDialogService } from "@app/components/common/permission-dialog/permission-dialog.service";
import { WildfireNotificationDialogComponent } from "@app/components/wildfire-notification-dialog/wildfire-notification-dialog.component";
import { AGOLService } from "@app/services/AGOL-service";
import { CapacitorService } from "@app/services/capacitor-service";
import { NotificationService } from "@app/services/notification.service";
import { PermissionService } from "@app/services/permission.service";
import { PointIdService } from "@app/services/point-id.service";
import { App } from "@capacitor/app";
import { PluginListenerHandle } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { AppConfigService } from "@wf1/core-ui";
import { debounceTime } from "rxjs/operators";
import { LocationService } from "../../services/location.service";
import { MapConfigService } from "../../services/map-config.service";
import { PublishedIncidentService } from "../../services/published-incident-service";
import { ResponsiveDialogService } from "../../services/responsive-dialog.service";
import { PlaceData } from "../../services/wfnews-map.service/place-data";
import {
  ResourcesRoutes,
  getActiveMap,
  getCurrentCondition,
  hasOwn,
  hidePanel,
  isMobileView,
  isMobileView as mobileView,
  snowPlowHelper,
} from "../../utils";
import { SmkApi } from "../../utils/smk";
import { padExtent, paramToExtent } from "../../utils/preview-map";
import {
  SearchPageComponent,
  SearchResult,
} from "../search/search-page.component";
import * as turf from '@turf/turf';
import { sortAddressList } from '@app/utils/address-search';
import { syncBanMunicipalitiesLayer } from '@app/utils/prohibition-categories';
import { clearServerDataCaches } from '@app/utils/server-data-cache';
import { saveRecentSearch } from '@app/utils/recent-search';

export type SelectedLayer =
  | "evacuation-orders-and-alerts"
  | "area-restrictions"
  | "bans-and-prohibitions"
  | "smoke-forecast"
  | "fire-danger"
  | "local-authorities"
  | "routes-impacted"
  | "wildfire-stage-of-control"
  | "out-fires"
  | "all-layers";

declare const window: any;
// At the start zoom the province fills the screen, so centring a point there only shifts it.
const POINT_LINK_ZOOM = 8;
// The pane widths and slide, as $details-pane-width, -strip and -slide in the SCSS.
const PANE_OPEN_WIDTH = 400;
const PANE_STRIP_WIDTH = 24;
const PANE_SLIDE_MS = 200;
// CloudFront keeps map data for 5 minutes, so an earlier reload gets the same data.
const RELOAD_AFTER_AWAY_MS = 5 * 60 * 1000;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** The location FAB: `off` has no permission, `finding` has no position yet. */
export type LocationState = "off" | "finding" | "ready";

@Component({
  selector: "active-wildfire-map",
  templateUrl: "./active-wildfire-map.component.html",
  styleUrls: ["./active-wildfire-map.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveWildfireMapComponent
  implements OnInit, AfterViewInit, OnDestroy
{
  @ViewChildren("locationOptions") locationOptions: QueryList<ElementRef>;
  @ViewChild("bottom") bottomRef: ElementRef<HTMLElement>;
  @ViewChild("mapHost", { read: ElementRef }) mapHostRef: ElementRef<HTMLElement>;
  @ViewChild(MatAutocompleteTrigger, { read: MatAutocompleteTrigger })
  inputAutoComplete: MatAutocompleteTrigger;

  incidentsServiceUrl: string;
  mapConfig = null;
  smkApi: SmkApi;
  private resolveSmkApi: (api: SmkApi) => void;
  // getActiveMap() can still answer the page we came from, so wait for this page's own map.
  private smkApiReady = new Promise<SmkApi>((resolve) => (this.resolveSmkApi = resolve));
  selectedLayer: SelectedLayer;
  selectedPanel = "wildfire-stage-of-control";
  showAccordion: boolean;
  // The map width while the pane slides, so the map resizes once and not on each frame.
  heldMapWidth: number | null = null;
  searchText = undefined;
  resizeObserver: ResizeObserver;

  placeData: PlaceData;
  searchByLocationControl = new UntypedFormControl();
  public filteredOptions: SearchResult[] = [];
  SMK: any;
  /** Search markers by rounded lat/lng, so a hover can replace the right one. */
  markers: Record<string, any> = {};
  url;
  incidentRefs: any[];
  savedLocationlabelsToShow: any[] = [];
  savedLocationlabels: any[] = [];

  locationState: LocationState = "off";
  private locating = false;
  private resumeListener: Promise<PluginListenerHandle>;
  private pauseListener: Promise<PluginListenerHandle>;
  private pausedAt: number | null = null;
  private refreshBanMunicipalities?: () => void;
  private readonly destroying = new AbortController();
  public userLocation;
  isMapLoaded = false;
  isAllLayersOpen = false;
  isLegendOpen = false;
  refreshAllLayers = false;
  isDataSourcesOpen = false;
  wildfireYear: string;

  public searchData: SearchResult;

  showPanel: boolean;
  useNearMe: boolean;
  identifyStatus: 'searching' | 'empty' | null = null;
  private identifyStatusTimer;

  public isMobileView = mobileView;
  public snowPlowHelper = snowPlowHelper;

  public sliderButtonHold = false;
  public clickedMyLocation = false;

  constructor(
    protected appConfigService: AppConfigService,
    protected router: Router,
    protected activedRouter: ActivatedRoute,
    private appConfig: AppConfigService,
    private mapConfigService: MapConfigService,
    private publishedIncidentService: PublishedIncidentService,
    private locationService: LocationService,
    protected dialog: MatDialog,
    protected cdr: ChangeDetectorRef,
    protected snackbarService: MatSnackBar,
    private responsiveDialog: ResponsiveDialogService,
    private agolService: AGOLService,
    private notificationService: NotificationService,
    protected capacitorService: CapacitorService,
    protected pointIdService: PointIdService,
    private permissionDialog: PermissionDialogService,
    private permissionService: PermissionService,
  ) {
    this.incidentsServiceUrl = this.appConfig.getConfig().rest["newsLocal"];
    this.placeData = new PlaceData();
    this.markers = new Array();
    const self = this;

    this.searchByLocationControl.valueChanges
      .pipe(debounceTime(200))
      .subscribe((val: string) => {
        if (!val) {
          this.filteredOptions = [];
          self.clearSearchMarkers();
          return;
        }

        if (val.length > 2 || this.clickedMyLocation) {
          this.filteredOptions = [];
          this.clearSearchMarkers();
          if (!this.isMobileView()) {
            this.inputAutoComplete.openPanel();
          }
          // search addresses
          if (val.length > 2) {
            this.placeData.searchAddresses(val).then((results) => {
              if (results) {
                const sortedResults = sortAddressList(
                  results,
                  val,
                );
                for (const result of sortedResults) {
                  this.filteredOptions.push({
                    id: result.loc,
                    type: "address",
                    title:
                      `${result.streetQualifier} ${result.civicNumber} ${result.streetName} ${result.streetType}`.trim() ||
                      result.localityName,
                    subtitle: result.localityName,
                    distance: "0",
                    relevance: /^\d/.test(val.trim()) ? 1 : 4,
                    location: result.loc,
                  });
                }
                this.filteredOptions.sort((a, b) =>
                  a.relevance > b.relevance
                    ? 1
                    : a.relevance < b.relevance
                      ? -1
                      : a.title.localeCompare(b.title),
                );
                this.pushTextMatchToFront(val);

                this.cdr.markForCheck();
              }
            });
          }
          // search incidents
          let searchFon = 0;
          while (searchFon < 2) {
            this.publishedIncidentService
              .fetchPublishedIncidentsList(
                1,
                50,
                this.clickedMyLocation && this?.userLocation?.coords
                  ? {
                      longitude: this.userLocation.coords.longitude,
                      latitude: this.userLocation.coords.latitude,
                      radius: 50,
                      searchText: null,
                      useUserLocation: false,
                    }
                  : null,
                this.clickedMyLocation ? null : val,
                Boolean(searchFon).valueOf(),
                ["OUT_CNTRL", "HOLDING", "UNDR_CNTRL"],
              )
              .toPromise()
              .then((incidents) => {
                if (incidents?.collection) {
                  for (const element of incidents.collection.filter(
                    (e) => e.stageOfControlCode !== "OUT",
                  )) {
                    this.filteredOptions.push({
                      id: element.incidentNumberLabel,
                      type: "incident",
                      title:
                        element.incidentName === element.incidentNumberLabel
                          ? element.incidentName
                          : `${element.incidentName} (${element.incidentNumberLabel})`,
                      subtitle: element.fireCentreName,
                      distance: "0",
                      relevance: /^\d/.test(val.trim()) ? 2 : 1,
                      location: [
                        Number(element.longitude),
                        Number(element.latitude),
                      ],
                    });
                  }
                  this.filteredOptions.sort((a, b) =>
                    a.relevance > b.relevance
                      ? 1
                      : a.relevance < b.relevance
                        ? -1
                        : a.title.localeCompare(b.title),
                  );
                  this.pushTextMatchToFront(val);
                  // what happens on mobile? Identify?
                  if (isMobileView()) {
                    this.identify(
                      [
                        this.userLocation.coords.longitude,
                        this.userLocation.coords.latitude,
                      ],
                      50000,
                    );
                  }
                  this.cdr.markForCheck();
                }
              });
            searchFon++;
          }

          // search evac orders
          let whereString = null;
          if (val?.length > 0) {
            whereString = `EVENT_NAME LIKE '%${val}%' OR ORDER_ALERT_STATUS LIKE '%${val}%' OR ISSUING_AGENCY LIKE '%${val}%'`;
          }
          this.agolService
            .getEvacOrders(
              this.clickedMyLocation ? null : whereString,
              this.clickedMyLocation && this?.userLocation?.coords
                ? {
                    x: this.userLocation?.coords?.longitude,
                    y: this.userLocation?.coords?.latitude,
                    radius: 50,
                  }
                : null,
              { returnCentroid: true, returnGeometry: false },
            )
            .toPromise()
            .then((evacs) => {
              if (evacs?.features) {
                for (const element of evacs.features) {
                  this.filteredOptions.push({
                    id: element.attributes.EMRG_OAA_SYSID,
                    type: (
                      element.attributes.ORDER_ALERT_STATUS as string
                    ).toLowerCase(),
                    title: element.attributes.EVENT_NAME,
                    subtitle: "", // Fire Centre would mean loading incident as well... evacs can cross centres
                    distance: "0",
                    relevance:
                      /^\d/.test(val.trim()) &&
                      (
                        element.attributes.ORDER_ALERT_STATUS as string
                      ).toLowerCase() === "order"
                        ? 2
                        : /^\d/.test(val.trim()) &&
                            (
                              element.attributes.ORDER_ALERT_STATUS as string
                            ).toLowerCase() === "alert"
                          ? 3
                          : /^\d/.test(val.trim()) === false &&
                              (
                                element.attributes.ORDER_ALERT_STATUS as string
                              ).toLowerCase() === "order"
                            ? 2
                            : 3,
                    location: [element.centroid.x, element.centroid.y],
                  });
                }
                this.filteredOptions.sort((a, b) =>
                  a.relevance > b.relevance
                    ? 1
                    : a.relevance < b.relevance
                      ? -1
                      : a.title.localeCompare(b.title),
                );
                this.pushTextMatchToFront(val);
                this.cdr.markForCheck();
              }
            });
        }
      });

    this.pauseListener = App.addListener("pause", () => this.onPause());
    this.resumeListener = App.addListener("resume", () => this.onResume());
  }

  ngOnDestroy() {
    this.destroying.abort();
    this.pauseListener?.then((handle) => handle.remove());
    this.resumeListener?.then((handle) => handle.remove());
  }

  onPause() {
    this.pausedAt = Date.now();
  }

  onResume() {
    this.refreshLocationState();
    const away = this.pausedAt === null ? 0 : Date.now() - this.pausedAt;
    this.pausedAt = null;
    if (away >= RELOAD_AFTER_AWAY_MS) {
      this.reloadMapData();
    }
  }

  private reloadMapData() {
    clearServerDataCaches();
    this.smkApi?.reloadDataLayers();
    this.refreshBanMunicipalities?.();
  }

  pushTextMatchToFront(val: string) {
    const matches: SearchResult[] = [];
    for (const result of this.filteredOptions) {
      if (
        result.type === "address" &&
        result.title.toLowerCase().includes(val.toLowerCase())
      ) {
        matches.push(result);
        const index = this.filteredOptions.indexOf(result);
        if (index) {
          this.filteredOptions.splice(index, 1);
        }
      }
    }

    if (matches.length > 0) {
      this.filteredOptions = matches.concat(this.filteredOptions);
    }
  }

  async ngAfterViewInit() {
    this.locationOptions.changes.subscribe(() => {
      this.locationOptions.forEach((option: ElementRef) => {
        option.nativeElement.addEventListener(
          "mouseover",
          this.onLocationOptionOver.bind(this),
        );
        option.nativeElement.addEventListener(
          "mouseout",
          this.onLocationOptionOut.bind(this),
        );
      });
    });

    this.appConfig.configEmitter.subscribe(() => {
      const mapConfig = [];

      this.mapConfigService
        .getMapConfig()
        .then((mapState) => {
          this.SMK = window["SMK"];
          mapConfig.push(mapState);
        })
        .then(() => {
          const deviceConfig = { viewer: { device: "desktop" } };
          this.mapConfig = [...mapConfig, deviceConfig, "theme=wf", "?"];
          this.isMapLoaded = true;
        })
        .catch((error) => {
          console.error("Error loading map:", error);
          this.isMapLoaded = false;
        });
    });
    this.activedRouter.queryParams.subscribe((params: ParamMap) => {
      // A Danger Rating link from a phone has a box but no centre.
      if (
        (params && params["longitude"] && params["latitude"]) ||
        (params && params["featureType"]) ||
        (params && params["extent"])
      ) {
        const long = Number(params["longitude"]);
        const lat = Number(params["latitude"]);
        // View on Map sends the area's box; a fixed zoom cut big areas off and shrank small ones.
        const extent = paramToExtent(params["extent"]);

        // set timeout to load smk features to load
        setTimeout(async () => {
          let result = null;
          let fireIsOutOrNotFound = false;
          if (params["featureType"] === "BCWS_ActiveFires_PublicView") {
            //wildfire notification
            try {
              const today = new Date();
              const fiscalYearStart = new Date(today.getFullYear(), 3, 1); // April 1st

              if (today < fiscalYearStart) {
                this.wildfireYear = (today.getFullYear() - 1).toString();
              } else {
                this.wildfireYear = today.getFullYear().toString();
              }

              result = await this.publishedIncidentService
                .fetchPublishedIncident(params["featureId"], this.wildfireYear)
                .toPromise();
              if (result?.stageOfControlCode === "OUT") {
                fireIsOutOrNotFound = true;
                const dialogRef = this.dialog.open(
                  WildfireNotificationDialogComponent,
                  {
                    ...noticeDialogConfig,
                    data: {
                      title: "This wildfire is Out",
                      text: "The wildfire is extinguished. To find this wildfire on the map, turn on the 'Out Wildfires' map layer.",
                    },
                  },
                );
                dialogRef.afterClosed().subscribe((action) => {
                  if (action["fullDetail"]) {
                    this.router.navigate([ResourcesRoutes.PUBLIC_INCIDENT], {
                      queryParams: {
                        fireYear: result.fireYear,
                        incidentNumber: result.incidentNumberLabel,
                        source: [ResourcesRoutes.ACTIVEWILDFIREMAP],
                      },
                    });
                  }
                });
              } else {
                this.panToLocation(long, lat, params["zoom"] || POINT_LINK_ZOOM);
              }
            } catch (error) {
              fireIsOutOrNotFound = true;
              console.error("Error fetching published incident:", error);
              this.dialog.open(WildfireNotificationDialogComponent, {
                ...noticeDialogConfig,
                data: {
                  title: "Wildfire not found",
                  text: "The wildfire you're looking for may have been a duplicate or entered in error, and has now been removed.",
                  text2:
                    "For more information, contact fireinfo@gov.bc.ca or call 1 888 336-7378 (3FOREST)",
                },
              });
            }
          } else if (extent) {
            this.zoomToExtent(extent);
          } else if (
            (params["areaRestriction"] &&
              params["areaRestriction"] === "true") ||
            (params["evacuationAlert"] &&
              params["evacuationAlert"] === "true") ||
            (params["activeWildfires"] && params["activeWildfires"] === "true")
          ) {
            this.panToLocation(long, lat, params["zoom"] ? params["zoom"] : 12);
          } else if (
            params["bansProhibitions"] &&
            params["bansProhibitions"] === "true"
          ) {
            this.panToLocation(long, lat, params["zoom"] ? params["zoom"] : 6);
          } else if (
            params["dangerRating"] &&
            params["dangerRating"] === "true"
          ) {
            this.panToLocation(long, lat, params["zoom"] ? params["zoom"] : 5);
          } else if (
            params["savedLocation"] &&
            params["savedLocation"] === "true"
          ) {
            this.panToLocation(long, lat, 8);
          } else {
            this.panToLocation(long, lat, params["zoom"] || POINT_LINK_ZOOM);
          }

          // turn on layers
          if (
            params["featureType"] === "British_Columbia_Area_Restrictions" ||
            (params["areaRestriction"] && params["areaRestriction"] === "true")
          ) {
            this.onSelectLayer("area-restrictions");
          }

          if (
            params["featureType"] ===
              "British_Columbia_Bans_and_Prohibition_Areas" ||
            (params["bansProhibitions"] &&
              params["bansProhibitions"] === "true")
          ) {
            this.onSelectLayer("bans-and-prohibitions");
          }

          if (
            params["featureType"] === "Evacuation_Orders_and_Alerts" ||
            (params["evacuationAlert"] && params["evacuationAlert"] === "true")
          ) {
            this.onSelectLayer("evacuation-orders-and-alerts");
          }

          if (
            params["featureType"] === "BCWS_ActiveFires_PublicView" ||
            (params["activeWildfires"] && params["activeWildfires"] === "true")
          ) {
            this.onSelectLayer("wildfire-stage-of-control");
          }

          // identify
          setTimeout(() => {
            if (long && lat) {
              if (!fireIsOutOrNotFound) {
                this.showPanel = true;
                if (result) {
                  let id = null;
                  if (result.fireOfNoteInd) {
                    id = "active-wildfires-fire-of-note";
                  } else {
                    if (result.stageOfControlCode === "OUT_CNTRL") {
                      id = "active-wildfires-out-of-control";
                    } else if (result.stageOfControlCode === "HOLDING") {
                      id = "active-wildfires-holding";
                    } else if (result.stageOfControlCode === "UNDR_CNTRL") {
                      id = "active-wildfires-under-control";
                    }
                  }
                  this.incidentRefs = [
                    {
                      notification: true,
                      geometry: {
                        coordinates: [long, lat],
                      },
                      layerId: id,
                      properties: {
                        fire_year: result.fireYear,
                        incident_name: result.incidentName,
                        incident_number_label: result.incidentNumberLabel,
                      },
                      title: result.incidentName,
                      type: "Feature",
                      _identifyPoint: {
                        latitude: Number(result.latitude),
                        longitude: Number(result.longitude),
                      },
                    },
                  ];
                  this.cdr.detectChanges();
                }
                // this.mapConfigService.getMapConfig().then(() => {
                //   this.identify([long, lat])
                // })
              }
            }
          }, 2000);
        }, 1000);

        // The link is used once, so a reload starts from the whole province again.
        this.router.navigate([], {
          relativeTo: this.activedRouter,
          queryParams: {},
          replaceUrl: true,
        });
      }
    });
  }

  panToLocation(long, lat, zoom?) {
    // A link that names only a layer has no point, so the map keeps the BC view.
    if (!Number.isFinite(long) || !Number.isFinite(lat)) {
      return;
    }
    this.smkApiReady.then(() => {
      this.smkApi.panToFeature(turf.point([long, lat]), zoom ? zoom : null);
    });
  }

  zoomToExtent(extent: number[]) {
    this.smkApiReady.then(() => {
      this.smkApi.with((smk) => smk.$viewer.setView({ extent: padExtent(extent) }));
    });
  }

  ngOnInit() {
    this.url =
      this.appConfigService.getConfig().application.baseUrl.toString() +
      this.router.url.slice(1);
    this.snowPlowHelper(this.url);
    this.showAccordion = true;
    this.refreshLocationState();
  }

  get maplibre() {
    return window['maplibregl'];
  }

  /** MapLibre has no layer group, so the search markers are tracked by hand. */
  private searchMarkers: any[] = [];

  private clearSearchMarkers() {
    this.searchMarkers.forEach((m) => m.remove());
    this.searchMarkers = [];
    this.markers = {};
  }

  /** A MapLibre marker from a DOM element, placed by its anchor. */
  private domMarker(el: HTMLElement, lon: number, lat: number, anchor = 'center') {
    return new this.maplibre.Marker({ element: el, anchor }).setLngLat([lon, lat]);
  }

  onLocationOptionOver(event) {
    const long = parseFloat(event.currentTarget.dataset.locLong);
    const lat = parseFloat(event.currentTarget.dataset.locLat);

    this.removeMarker([lat, long]);

    if (!long || !lat) {
      return;
    }

    const largerIcon = {
      iconSize: [40, 38],
      shadowAnchor: [4, 62],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    };

    this.highlight({ location: [long, lat] }, largerIcon);
  }

  addMarker(long: number, lat: number) {
    this.removeMarker([lat, long]);

    if (!long || !lat) {
      return;
    }

    const largerIcon = {
      iconSize: [40, 38],
      shadowAnchor: [4, 62],
      popupAnchor: [1, -34],
      shadowSize: [41, 41],
    };

    this.highlight({ location: [long, lat] }, largerIcon);
  }

  onLocationOptionOut(event) {
    const long = parseFloat(event.currentTarget.dataset.locLong);
    const lat = parseFloat(event.currentTarget.dataset.locLat);

    this.removeMarker([lat, long]);

    if (!long || !lat) {
      return;
    }

    this.highlight({ location: [long, lat] });
  }

  highlight(place, iconSettings?) {
    if (!iconSettings) {
      iconSettings = {
        iconSize: [20, 19],
        iconAnchor: [10, 9],
        shadowAnchor: [4, 62],
        popupAnchor: [-3, -76],
        shadowSize: [21, 21],
      };
    }

    const [width, height] = iconSettings.iconSize;
    const star = document.createElement('img');
    star.src = '/assets/images/svg-icons/star-gold.svg';
    star.width = width;
    star.height = height;
    star.style.pointerEvents = 'none';

    const [lon, lat] = place.location;
    const marker = this.domMarker(star, lon, lat)
      .addTo(getActiveMap(this.SMK).$viewer.map);

    this.markers[this.serializeLatLng({ lat, lng: lon })] = marker;
    this.searchMarkers.push(marker);
  }

  serializeLatLng(latLng) {
    const latRounded = Math.round((latLng["lat"] + Number.EPSILON) * 100) / 100;
    const longRounded =
      Math.round((latLng["lng"] + Number.EPSILON) * 100) / 100;

    const latLongRounded = {
      latRounded,
      longRounded,
    };

    return JSON.stringify(latLongRounded);
  }

  removeMarker(latLng) {
    const self = this;
    this.clearSearchMarkers();

    this.filteredOptions.forEach((result) => {
      const first = this.serializeLatLng({ lat: latLng[0], lng: latLng[1] });
      const second = this.serializeLatLng({
        lat: result.location[0],
        lng: result.location[1],
      });
      if (first !== second) {
        self.highlight(result);
      }
    });
  }

  onLocationSelected(selectedOption) {
    this.snowPlowHelper(this.url, {
      action: "location_search",
      text: selectedOption.address,
    });
    const self = this;
    self.clearSearchMarkers();
    const locationControlValue = selectedOption.title;
    this.searchByLocationControl.setValue(locationControlValue.trim(), {
      onlySelf: true,
      emitEvent: false,
    });
    this.highlight(selectedOption);
    getActiveMap(this.SMK).$viewer.panToFeature(
      turf.point(selectedOption.location),
      12,
    );
    if (selectedOption.type !== "address") {
      setTimeout(() => {
        this.identify(selectedOption.location);
      }, 1000);
    }
  }

  clearSearchLocationControl() {
    this.searchByLocationControl.reset();
    this.clearMyLocation();
  }

  initMap(smk: any) {
    this.smkApi = new SmkApi(smk);
    this.resolveSmkApi(this.smkApi);
    this.refreshBanMunicipalities = syncBanMunicipalitiesLayer(smk);
    this.initializeLayers();
  }

  onToggleAccordion() {
    const middle = this.visibleMapMiddle();
    // The collapsed width is wide enough for both ends of the slide.
    this.heldMapWidth = this.bottomRef.nativeElement.clientWidth - PANE_STRIP_WIDTH;
    this.showAccordion = !this.showAccordion;
    this.resizeMapInPlace();

    // The held map spans the strip to the right edge, so the end view's middle sits right of its centre.
    const paneWidth = this.showAccordion ? PANE_OPEN_WIDTH : PANE_STRIP_WIDTH;
    this.smkApi?.with((smk) => middle && smk.$viewer.map.easeTo({
      center: middle,
      offset: [(paneWidth - PANE_STRIP_WIDTH) / 2, 0],
      duration: PANE_SLIDE_MS,
      easing: easeOutCubic,
    }));
  }

  private visibleMapMiddle() {
    const map = this.smkApi?.with((smk) => smk.$viewer.map);
    if (!map) {
      return null;
    }
    const visible = this.mapHostRef.nativeElement.parentElement.getBoundingClientRect();
    const canvas = map.getCanvas().getBoundingClientRect();
    return map.unproject([visible.left + visible.width / 2 - canvas.left, canvas.height / 2]);
  }

  onPaneSlideEnd(event: TransitionEvent) {
    if (event.target !== event.currentTarget || event.propertyName !== "width") {
      return;
    }
    this.heldMapWidth = null;
    this.resizeMapInPlace();
  }

  // The map grows or shrinks on its left, so pan by half of that to keep the land still.
  // The easeTo in onToggleAccordion does the pan that the user sees.
  private resizeMapInPlace() {
    this.cdr.detectChanges();
    const map = this.smkApi?.with((smk) => smk.$viewer.map);
    if (!map) {
      return;
    }
    const before = map.getCanvas().clientWidth;
    map.resize();
    const grew = map.getCanvas().clientWidth - before;
    if (grew) {
      map.panBy([-grew / 2, 0], { animate: false });
    }
  }

  // The status sits where the panel opens, so the user looks in one place.
  onIdentifyState(state: 'searching' | null) {
    clearTimeout(this.identifyStatusTimer);
    this.identifyStatus = state;
    if (state === 'searching') {
      this.closeIdentifyPanel();
    }
  }

  onIdentifyStatusClosed() {
    clearTimeout(this.identifyStatusTimer);
    this.identifyStatus = null;
  }

  closeIdentifyPanel() {
    this.showPanel = false;
    hidePanel("desktop-preview");
    getActiveMap().showFeature("area-highlight");
    getActiveMap().showFeature("pin-drop");
  }

  async onSelectIncidents(incidentRefs) {
    this.showPanel = true;
    const tempIncidentRefs = Object.keys(incidentRefs).map(
      (key) => incidentRefs[key],
    );

    if (
      this.useNearMe &&
      getActiveMap().$viewer.displayContext.layers.itemId["weather-stations"] &&
      getActiveMap().$viewer.displayContext.layers.itemId["weather-stations"][0]
        .isVisible
    ) {
      try {
        const station = await this.pointIdService.fetchNearestWeatherStation(
          this.userLocation?.coords.latitude,
          this.userLocation?.coords.longitude,
        );
        station.validHour = getCurrentCondition(station);
        const weatherStation = {
          type: "Feature",
          layerId: "weather-stations",
          title: station.stationName,
          properties: "weather-stations",
          data: station,
          geometry: {
            type: "Point",
            coordinates: [station.longitude, station.latitude],
          },
        };
        tempIncidentRefs.push(weatherStation);
      } catch (error) {
        console.error("Error fetching weather station:", error);
        // Handle error appropriately
      }
      this.useNearMe = false;
    }
    this.incidentRefs = tempIncidentRefs;

    clearTimeout(this.identifyStatusTimer);
    this.identifyStatus = null;

    // A click that finds nothing closes the panel from the previous click.
    if (!tempIncidentRefs.length) {
      this.closeIdentifyPanel();
      this.identifyStatus = "empty";
      this.identifyStatusTimer = setTimeout(() => {
        this.identifyStatus = null;
        this.cdr.markForCheck();
      }, 3000);
      return;
    }

    // On mobile the results Drawer keeps the point above itself.
    if (!this.isMobileView() && this.incidentRefs[0]._identifyPoint) {
      this.panToLocation(
        this.incidentRefs[0]._identifyPoint.longitude,
        this.incidentRefs[0]._identifyPoint.latitude,
      );
    }
  }

  async initializeLayers() {
    try {
      const selectedLayer = await Preferences.get({ key: "selectedLayer" });
      this.selectedLayer =
        (selectedLayer.value as SelectedLayer) || "wildfire-stage-of-control";
      this.onSelectLayer(this.selectedLayer);
      this.isMapLoaded = true;
      this.notificationService
        .getUserNotificationPreferences()
        .then((response) => {
          // The stored token goes stale when FCM rotates it. This is one of the two places
          // that brings it back in step. It must run before the early return below.
          this.notificationService.syncNotificationToken(response);

          try {
            const SMK = window["SMK"];
            const map = getActiveMap(SMK).$viewer.map;

            if (!response.notifications) {
              return;
            }

            map.on("zoomend", () => {
              this.updateSavedLocationLabelVisibility();
            });

            this.resizeObserver = new ResizeObserver(() => {
              map.resize();
            });

            this.resizeObserver.observe(map.getContainer());

            for (const smkMap in SMK.MAP) {
              if (hasOwn(SMK.MAP, smkMap)) {
                for (const item of response.notifications) {
                  try {
                    const [lon, lat] = item.point.coordinates;
                    const map = getActiveMap(this.SMK).$viewer.map;

                    const pin = document.createElement("img");
                    pin.src = "/assets/images/svg-icons/blue-white-location-icon.svg";
                    pin.width = 32;
                    pin.height = 32;
                    pin.style.pointerEvents = "none";
                    // The foot of the pin marks the point.
                    this.domMarker(pin, lon, lat, "bottom").addTo(map);

                    const el = document.createElement("div");
                    el.className = "marker-label";
                    const text = document.createElement("div");
                    text.className = "custom-marker";
                    text.setAttribute(
                      "style",
                      "margin-top: -20px; margin-left: 25px; height: 1.2em; text-wrap: nowrap; display:flex; align-items: center; justify-content: left; text-align: center; color: #000; font-family: 'BCSans', 'Open Sans', Verdana, Arial, sans-serif; font-size: 16px; font-style: normal; font-weight: 600;",
                    );
                    // A Saved Location name is user text, so set it as text.
                    text.textContent = item.notificationName;
                    el.appendChild(text);
                    el.style.pointerEvents = "none";

                    const label = this.domMarker(el, lon, lat, "top-left")
                      .setOffset([-6, -6])
                      .addTo(map);
                    this.savedLocationlabels.push(label);
                    this.savedLocationlabelsToShow.push(label);
                  } catch (markerError) {
                    console.error("Error adding marker or label:", markerError);
                  }
                }
              }
            }
            map.resize();
          } catch (smkError) {
            console.error("Error in SMK setup:", smkError);
          }
        })
        .catch((notificationError) => {
          console.error(
            "Error fetching user notification preferences:",
            notificationError,
          );
        });
      this.cdr.detectChanges();
    } catch (initializationError) {
      console.error("Error during layer initialization:", initializationError);
    }
  }
  private updateSavedLocationLabelVisibility() {
    // showing the savedLocation label only start with zoom level 5
    const map = getActiveMap(this.SMK).$viewer.map;
    const currentZoom = map.getZoom();
    if (currentZoom < 5) {
      this.removeAllSavedLocationLabels();
    } else {
      this.addAllSavedLocationLabels();
    }
  }

  private removeAllSavedLocationLabels() {
    // Iterate over the array of markers and remove them from the map
    for (const label of this.savedLocationlabelsToShow) {
      label.remove();
    }
    this.savedLocationlabelsToShow = [];
  }

  private addAllSavedLocationLabels() {
    const map = getActiveMap(this.SMK).$viewer.map;
    if (this.savedLocationlabelsToShow?.length === 0) {
      for (const label of this.savedLocationlabels) {
        label.addTo(map);
        this.savedLocationlabelsToShow.push(label);
      }
    }
  }

  onSelectLayer(selectedLayer: SelectedLayer) {
    this.selectedLayer = selectedLayer;
    this.selectedPanel = this.selectedLayer;

    this.snowPlowHelper(this.url, {
      action: "feature_layer_navigation",
      text: this.selectedLayer,
    });

    Preferences.set({
      key: "selectedLayer",
      value: this.selectedLayer,
    });

    const layers = [
      /* 00 */ { itemId: "active-wildfires", visible: true }, // Always on
      /* 01 */ { itemId: "evacuation-orders-and-alerts-wms", visible: false },
      /* 02 */ {
        itemId: "evacuation-orders-and-alerts-wms-highlight",
        visible: false,
      },
      /* 03 */ { itemId: "danger-rating", visible: false },
      /* 04 */ { itemId: "bans-and-prohibitions", visible: false },
      /* 05 */ { itemId: "bans-and-prohibitions-highlight", visible: false },
      /* 06 */ { itemId: "area-restrictions", visible: false },
      /* 07 */ { itemId: "area-restrictions-highlight", visible: false },
      /* 08 */ { itemId: "fire-perimeters", visible: true }, // Always on
      /* 09 */ { itemId: "active-wildfires-out", visible: false },
      /* 10 */ { itemId: "closed-recreation-sites", visible: false },
      /* 11 */ { itemId: "drive-bc-active-events", visible: false },
      /* 12 */ { itemId: "bc-fire-centres", visible: true }, // Always on
      /* 13 */ { itemId: "prescribed-fire", visible: false }, // Currently, we don't display this, but we keep it for consistency in indexing.
      /* 14 */ { itemId: "eccc-pm25-smoke-forecast", visible: false },
      /* 15 */ { itemId: "clab-indian-reserves", visible: false },
      /* 16 */ { itemId: "fnt-treaty-land", visible: false },
      /* 17 */ { itemId: "abms-municipalities", visible: false },
      /* 18 */ { itemId: "abms-regional-districts", visible: false },
      /* 19 */ { itemId: "bans-and-prohibitions-cat1", visible: false },
      /* 20 */ { itemId: "bans-and-prohibitions-cat2", visible: false },
      /* 21 */ { itemId: "bans-and-prohibitions-cat3", visible: false },
      /* 22 */ { itemId: "active-wildfires-fire-of-note", visible: true }, // Always on
      /* 23 */ { itemId: "active-wildfires-out-of-control", visible: true }, // Always on
      /* 24 */ { itemId: "active-wildfires-holding", visible: true }, // Always on
      /* 25 */ { itemId: "active-wildfires-under-control", visible: true }, // Always on
      /* 26 */ { itemId: "bc-fire-centres-labels", visible: true }, // Always on
      /* 27 */ { itemId: "bans-and-prohibitions-municipalities", visible: false },

      // Not in a feature but need to be cleared
      { itemId: "current-conditions--default", visible: false },
      { itemId: "precipitation", visible: false },
      { itemId: "protected-lands-access-restrictions", visible: false },
      { itemId: "radar-1km-rrai--radarurpprecipr14-linear", visible: false },
      { itemId: "weather-stations", visible: true },
    ];
    try {
      switch (this.selectedLayer) {
        case "evacuation-orders-and-alerts":
          layers[1].visible = true;
          layers[2].visible = true;
          break;

        case "area-restrictions":
          layers[6].visible = true;
          // gives a 404 error from SMK
          // layers[7].visible = true;
          break;

        case "bans-and-prohibitions":
          layers[5].visible = true;
          layers[19].visible = true;
          layers[20].visible = true;
          layers[21].visible = true;
          break;

        case "smoke-forecast":
          layers[14].visible = true;
          break;

        case "fire-danger":
          layers[0].visible = true;
          layers[3].visible = true;
          break;

        case "local-authorities":
          layers[15].visible = true;
          layers[16].visible = true;
          layers[17].visible = true;
          layers[18].visible = true;
          break;

        case "routes-impacted":
          layers[11].visible = true;
          break;

        case "out-fires":
          layers[9].visible = true;
          break;

        case "all-layers":
          break;

        default:
          layers[0].visible = true;
          layers[22].visible = true;
          layers[23].visible = true;
          layers[24].visible = true;
          layers[25].visible = true;
      }
    } catch (error) {
      console.error("Error activating layers:", error);
    }
    // A link to the map can pick a layer before the map exists.
    this.smkApiReady.then(() => {
      this.smkApi.setDisplayContextItemsVisible(...layers);
      this.refreshAllLayers = true;
    });
  }

  async useMyCurrentLocation() {
    // A second tap waits for the first request to finish.
    if (this.locating) {
      return;
    }
    this.locating = true;
    this.snowPlowHelper(this.url, {
      action: "near_me_map_click",
    });
    this.snowPlowHelper(this.url, {
      action: "find_my_location",
    });

    this.searchText = undefined;

    try {
      // A tap asks. When a prompt cannot help, the dialog gives the way out.
      const result = await this.permissionDialog.ensure("location", {
        reason: PERMISSION_DIALOG.location.reason.map,
      });
      if (result !== "granted") {
        this.setLocationState("off");
        return;
      }
      if (this.locationState !== "ready") {
        this.setLocationState("finding");
      }

      const position = await this.locationService.findPosition(
        this.destroying.signal,
      );
      if (!position) {
        return;
      }
      this.userLocation = position;
      this.setLocationState("ready");

      const long = position.coords.longitude;
      const lat = position.coords.latitude;
      if (lat && long) {
        this.showAreaHighlight([long, lat], 50);
        this.showLocationMarker({
          type: "Point",
          coordinates: [long, lat],
        });
        // The next tap clears the marker, so the button only counts as clicked once
        // there is a marker. Setting this before the position ate every second tap.
        this.clickedMyLocation = true;
        if (isMobileView()) {
          this.useNearMe = true;
        }
      }
      this.searchByLocationControl.setValue(lat + "," + long);
    } finally {
      this.locating = false;
    }
  }

  /** The FAB shows the permission; its colour shows whether a position is ready. */
  async refreshLocationState() {
    const state = await this.permissionService.check("location");
    if (state !== "granted") {
      this.setLocationState("off");
      return;
    }
    this.setLocationState("finding");
    // 60 s: a cold GPS fix is slow. A tap in the meantime shares this request.
    const position = await this.locationService.getGpsPositionIfPermitted();
    if (position) {
      this.userLocation = position;
      this.setLocationState("ready");
    }
  }

  private setLocationState(state: LocationState) {
    this.locationState = state;
    if (!this.destroying.signal.aborted) {
      this.cdr.detectChanges();
    }
  }

  get locationLabel(): string {
    if (this.clickedMyLocation) {
      return "Clear my location";
    }
    return {
      off: "Location is off",
      finding: "Finding your location",
      ready: "Show my location",
    }[this.locationState];
  }

  showAreaHighlight(center, radius) {
    const circle = turf.circle(center, radius, {
      steps: 40,
      units: "kilometers",
    });
    this.smkApi?.showFeature("near-me-highlight3x", circle);
    this.smkApi?.panToFeature(circle, 10);
  }

  showLocationMarker(point) {
    this.smkApi?.showFeature("my-location", point, {
      htmlMarker: () => {
        const el = document.createElement("div");
        el.className = "wfone-my-location";
        el.innerHTML = '<i class="material-icons">my_location</i>';
        el.style.pointerEvents = "none";
        return el;
      },
    });
  }

  clearMyLocation() {
    this.smkApi?.showFeature("near-me-highlight3x");
    this.smkApi?.showFeature("my-location");
    this.clickedMyLocation = false;
    this.useNearMe = false;
  }

  isChecked(layer: SelectedLayer) {
    return this.selectedLayer === layer;
  }

  setupScrollForLayersComponent() {
    const scroller = document.querySelector(".layer-buttons");
    scroller.addEventListener(
      "wheel",
      (e: WheelEvent) => {
        scroller.scrollLeft += e.deltaY;
      },
      { passive: true },
    );
  }

  openAllLayers() {
    this.snowPlowHelper(this.url, {
      action: "all_layers_map_click",
    });
    this.isAllLayersOpen = !this.isAllLayersOpen;
    this.isLegendOpen = false;
  }

  handleLayerChange() {
    this.selectedLayer = "all-layers";
    this.selectedPanel = "all-layers";
  }

  handleDrawerVisibilityChange(isVisible: boolean) {
    if (!isVisible) {
      this.isDataSourcesOpen = false;
    }
  }

  showLegend() {
    this.isLegendOpen = !this.isLegendOpen;
    this.isAllLayersOpen = false;
  }

  openSearchPage() {
    this.snowPlowHelper(this.url, {
      action: "search_map_click",
    });
    const dialogRef = this.responsiveDialog.open(
      SearchPageComponent,
      "450px",
      "650px",
      this.searchData,
    );

    dialogRef.afterClosed().subscribe((result: SearchResult | boolean) => {
      this.clearSearchMarkers();
      // Escape and a backdrop click close with undefined, not false
      if (result) {
        this.searchData = result as SearchResult;
        // we have a selected result returned. Zoom to the provided lat long
        // identify if it's a feature, show a marker for addresses
        this.mapConfigService.getMapConfig().then(() => {
          getActiveMap().$viewer.panToFeature(
            turf.point([
              this.searchData.location[0],
              this.searchData.location[1],
            ]),
            10,
          );

          if (this.searchData.type !== "address") {
            // if we have an evac order or alert, turn on that layer
            if (
              ["order", "alert"].includes(this.searchData.type.toLowerCase())
            ) {
              this.onSelectLayer("evacuation-orders-and-alerts");
            }

            this.identify(this.searchData.location);
          } else {
            this.addMarker(
              this.searchData.location[0],
              this.searchData.location[1],
            );
          }
        });
        // then add to the most recent search list
        saveRecentSearch(this.searchData);
      } else {
        this.searchData = null;
      }
    });
  }

  identify(location: number[], buffer: number = 1) {
    const point = turf.point(location);
    const buffered = turf.buffer(point, buffer, { units: "meters" });
    const bbox = turf.bbox(buffered);
    const poly = turf.bboxPolygon(bbox);
    /*
    let dialogRef = this.dialog.open(WildfireNotificationDialogComponent, {
      autoFocus: false,
      width: '80vw',
      data: {
        title: "TEST PURPOSE",
        text: JSON.stringify(turf) +' | ' + JSON.stringify(point) + ' | ' + JSON.stringify(buffer) + ' | ' + bbox + ' | ' + JSON.stringify(poly),
        text2: location[1] + ' | ' + location[0]
      }
    });
*/

    getActiveMap().$viewer.identifyFeatures(
      {
        map: { latitude: Number(location[1]), longitude: Number(location[0]) },
        screen: { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      },
      poly,
    );
  }

  slideLayerButtons(slide: number) {
    const layerButtons = document.getElementById("layer-buttons");
    const mapContainer = document.getElementById("map-container");
    if (layerButtons && mapContainer && this.sliderButtonHold) {
      layerButtons.scrollLeft += slide;
    }

    if (this.sliderButtonHold) {
      setTimeout(() => this.slideLayerButtons(slide), 100);
    }
  }

  showLeftLayerScroller(): boolean {
    const layerButtons = document.getElementById("layer-buttons");
    return layerButtons?.scrollLeft > 0;
  }

  showRightLayerScroller(): boolean {
    const layerButtons = document.getElementById("layer-buttons");
    const mapContainer = document.getElementById("map-container");
    return (
      layerButtons?.scrollLeft <
      layerButtons.scrollWidth - mapContainer.scrollWidth
    );
  }
}
