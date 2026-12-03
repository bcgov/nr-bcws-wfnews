import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {
  FOCUS_DURATION_MS,
  IdentifyActionsService,
  TAP_MAX_ZOOM,
  currentView,
  fitBoundsSnapped,
  tapCircleExtent,
} from '@app/services/identify-actions.service';
import { PointIdService } from '@app/services/point-id.service';
import { PublishedIncidentService } from '@app/services/published-incident-service';
import {
  addMarker,
  clearMarker,
  pingMarkerAgain,
  getActiveMap,
  hidePanel,
  showPanel,
} from '@app/utils';
import {
  BAN_LAYER_IDS,
  IdentifyResults,
  LOCAL_AUTHORITY_LAYER_IDS,
  clearIdentifyOnMap,
  groupIdentifyResults,
  identifyTitle,
} from '@app/utils/identify-results';
import { pinDropElement } from '@app/utils/map-markers';
import { flashArea, highlightArea, pingPoint, ringsToExtent } from '@app/utils/preview-map';
import {
  DRAWER_DURATION_MS,
  MobileSlidingDrawerComponent,
} from '../common/mobile-sliding-drawer/mobile-sliding-drawer.component';
import { IncidentLoad } from '../identify-results/identify-card/identify-card.component';
import * as turf from '@turf/turf';
import { timeout } from 'rxjs/operators';

// After this, a detail that has not come is given up, so it cannot move the map later.
const DETAIL_TIMEOUT_MS = 10000;
// Room round a fitted area: the layer buttons sit on the top of the map.
const FOCUS_PADDING = { top: 88, side: 32, bottom: 24 };
// Below this, the Drawer covers so much that a fit would only zoom far out.
const MIN_FOCUS_HEIGHT = 48;

@Component({
  selector: 'wfnews-identify-drawer',
  templateUrl: './identify-drawer.component.html',
  styleUrls: ['./identify-drawer.component.scss'],
})
export class IdentifyDrawerComponent implements OnChanges, OnDestroy {
  @Input() incidentRefs: any[];
  @ViewChild(MobileSlidingDrawerComponent) drawer: MobileSlidingDrawerComponent;

  currentIncidentRefs: any[];
  storedIncidentRefs: any[];
  results: IdentifyResults = groupIdentifyResults([]);
  showPanel: boolean;
  allowBackToIncidentsPanel: boolean;
  identifyItem: any;
  identifyIncident: any = {};
  pinDrop: any;
  defaultZoomLevel = 13;
  addMarker = addMarker;
  clearMarker = clearMarker;
  pingMarkerAgain = pingMarkerAgain;

  removeIdentity = false;
  incidentLoad: IncidentLoad = null;

  private selection = 0;
  private zoomRequest = 0;
  private watchedMap: any;
  // The area to fit, kept until the fit is done so a Drawer move during it can fit again.
  private focus: { extent: number[]; maxZoom?: number; fitted?: boolean } | null = null;
  private fitEnds = 0;
  // The Drawer height the map was placed for; 0 while the Drawer is closed.
  private placedHeight = 0;
  constructor(
    private publishedIncidentService: PublishedIncidentService,
    private cdr: ChangeDetectorRef,
    private actions: IdentifyActionsService,
    private pointIdService: PointIdService,
  ) {}

  ngOnDestroy(): void {
    this.clearMarker();
    this.watchedMap?.off('movestart', this.onMapMoveStart);
  }

  ngOnChanges(changes: SimpleChanges) {
    if (
      !this.removeIdentity ||
      (changes?.incidentRefs?.currentValue &&
        changes.incidentRefs.currentValue.length > 0)
    ) {
      this.removeIdentity = false;
      this.showPanel = false;
      this.identifyIncident = null;
      this.incidentLoad = null;
      this.newSelection();

      const incidentRefs = changes?.incidentRefs?.currentValue;
      if (incidentRefs) {
        this.currentIncidentRefs = incidentRefs;
        this.focusTapPoint();
        this.handleLayersSelection();
      }
    }
  }

  async handleLayersSelection(returnFromPreiviewPanel: boolean = false) {
    this.clearMarker();
    if (returnFromPreiviewPanel && this.storedIncidentRefs) {
      // clicked back from preiview panel
      this.currentIncidentRefs = this.storedIncidentRefs;
    }

    if (this.currentIncidentRefs.length === 1 && this.allowBackToIncidentsPanel) {
      // only show preview detial if it is through openPreviewPanel(). We will always the preview list page by clicking on map, even there is only single item.
      this.showPanel = true;
      showPanel('identify-panel-wrapper');
      hidePanel('desktop-preview');
      // Passing no geometry empties the acetate.
      getActiveMap().showFeature('area-highlight');
      if (this.pinDrop) {
        getActiveMap().showFeature('pin-drop');
        this.pinDrop = false;
      }

      this.identifyItem = this.currentIncidentRefs[0];
      if (this.identifyItem.layerId === 'weather-stations') {
        // The parent is OnPush, so the card does not update on its own.
        this.pointIdService
          .loadStationWeather(this.identifyItem)
          .then(() => this.cdr.markForCheck());
      }
      this.newSelection();
      if (this.incidentKey(this.identifyItem)) {
        this.loadIncident();
      } else if (this.identifyItem.layerId.includes('weather-stations')) {
        // Nothing on the map marks a station, so a zoom would look random.
      } else if (this.identifyItem.layerId.includes('danger-rating')) {
        // A rating area has the same colour as its neighbours, so the glow shows which one it is.
        this.zoomIn(undefined, true);
      } else if (
        ['bans-and-prohibitions', 'evacuation-orders-and-alerts', 'area-restrictions'].some(str => this.identifyItem.layerId.includes(str))
      ) {
        this.zoomIn(getActiveMap().$viewer.map.getZoom());
      } else {
        this.zoomIn(this.defaultZoomLevel);
      }
      const SMK = window['SMK'];
      const map = getActiveMap(SMK);

      if (map) {
        map.$viewer.identified.clear();
        map.$sidepanel.setExpand(0);
      }
      this.removeIdentity = true;
    } else if (this.currentIncidentRefs.length >= 1) {
      // multiple features within clicked area
      this.identifyItem = null;
      this.showPanel = true;
      showPanel('identify-panel-wrapper');
      hidePanel('desktop-preview');
      this.results = groupIdentifyResults(this.currentIncidentRefs);
    }
  }

  private incidentKey(item: any): { incidentNumber: string; fireYear: string } | null {
    const incidentNumber =
      item?.layerId === 'fire-perimeters' ? item.properties?.FIRE_NUMBER : item?.properties?.incident_number_label;
    const fireYear =
      item?.layerId === 'fire-perimeters' ? item.properties?.FIRE_YEAR : item?.properties?.fire_year;
    return incidentNumber && fireYear ? { incidentNumber, fireYear } : null;
  }

  // Not awaited by the caller, so the card shows the title at once and the details when they come.
  async loadIncident() {
    const key = this.incidentKey(this.identifyItem);
    if (!key) {
      return;
    }
    const selection = this.selection;
    const zoomRequest = this.zoomRequest;
    this.incidentLoad = 'loading';
    this.cdr.markForCheck();
    let result: any;
    let unpublished = false;
    try {
      result = await this.publishedIncidentService
        .fetchPublishedIncident(key.incidentNumber, key.fireYear)
        .pipe(timeout(DETAIL_TIMEOUT_MS))
        .toPromise();
    } catch (error) {
      console.error('Unable to identify', error);
      // A 404 means the fire has no published Incident, so a retry cannot help.
      unpublished = error?.status === 404;
    }
    if (selection !== this.selection) {
      return;
    }
    this.identifyIncident = result ?? null;
    this.incidentLoad = result ? 'done' : unpublished ? 'unavailable' : 'failed';
    if (result) {
      this.addMarker(result);
    }
    if (zoomRequest === this.zoomRequest) {
      this.zoomIn(this.defaultZoomLevel);
    }
    this.cdr.markForCheck();
  }

  // A new selection, or a close, makes every answer still on its way out of date.
  private newSelection() {
    this.selection++;
    this.zoomRequest++;
    this.focus = null;
    this.watchMapGestures();
  }

  // Zooms in to the identify circle above the Drawer. It does not zoom out.
  private focusTapPoint() {
    const point = this.currentIncidentRefs?.[0]?._identifyPoint;
    if (!point?.longitude || !point?.latitude) {
      return;
    }
    let zoom: number;
    try {
      zoom = getActiveMap().$viewer.map.getZoom();
    } catch {
      return;
    }
    this.fitFocus(tapCircleExtent(Number(point.longitude), Number(point.latitude), zoom), Math.max(zoom, TAP_MAX_ZOOM));
  }

  private fitFocus(extent: number[], maxZoom?: number) {
    this.focus = { extent, maxZoom };
    this.refitFocus();
  }

  private activeMap(): any {
    try {
      return getActiveMap()?.$viewer?.map;
    } catch {
      return null;
    }
  }

  // Padding below the part of the map that a Drawer of this height leaves.
  private bottomPadding(map: any, drawerHeight: number): number {
    const box = map.getContainer().getBoundingClientRect();
    return Math.max(0, box.bottom - (window.innerHeight - drawerHeight)) + FOCUS_PADDING.bottom;
  }

  // Fits the area in the part of the map that the Drawer does not cover.
  private refitFocus() {
    const map = this.activeMap();
    if (!map || !this.focus) {
      return;
    }
    const drawerHeight = this.drawer?.restingHeight() ?? 0;
    this.placedHeight = drawerHeight;
    // A fit before the Drawer opens is moved again when it opens. Its first rest fits instead.
    if (!drawerHeight) {
      return;
    }
    const bottom = this.bottomPadding(map, drawerHeight);
    if (map.getContainer().clientHeight - bottom - FOCUS_PADDING.top < MIN_FOCUS_HEIGHT) {
      return;
    }
    const [west, south, east, north] = this.focus.extent;
    // A fit cut short by the Drawer fits again; the zoom is not settled yet.
    const duration = this.focus.fitted ? DRAWER_DURATION_MS : FOCUS_DURATION_MS;
    fitBoundsSnapped(
      map,
      [[west, south], [east, north]],
      {
        padding: { top: FOCUS_PADDING.top, left: FOCUS_PADDING.side, right: FOCUS_PADDING.side, bottom },
        // An undefined maxZoom replaces MapLibre's default and makes the camera NaN.
        ...(this.focus.maxZoom !== undefined && { maxZoom: this.focus.maxZoom }),
        ...(this.focus.fitted && { linear: true }),
        duration,
      },
    );
    this.focus.fitted = true;
    this.fitEnds = performance.now() + duration;
  }

  onDrawerRest(height: number) {
    const placed = this.placedHeight;
    if (this.focus && (!this.focus.fitted || performance.now() < this.fitEnds)) {
      this.refitFocus();
    } else if (placed && height && height !== placed) {
      this.slideMiddle(placed, height);
    }
    this.placedHeight = height;
  }

  // The point in the middle of the visible map stays there; the zoom does not change.
  private slideMiddle(fromHeight: number, toHeight: number) {
    const map = this.activeMap();
    if (!map) {
      return;
    }
    const shift = (this.bottomPadding(map, toHeight) - this.bottomPadding(map, fromHeight)) / 2;
    map.panBy([0, shift], { duration: DRAWER_DURATION_MS });
  }

  // A zoom that arrives after the user moved the map would take the map away from them.
  private watchMapGestures() {
    let map: any;
    try {
      map = getActiveMap()?.$viewer?.map;
    } catch {
      return;
    }
    if (!map || map === this.watchedMap) {
      return;
    }
    this.watchedMap?.off('movestart', this.onMapMoveStart);
    this.watchedMap = map;
    map.on('movestart', this.onMapMoveStart);
  }

  private onMapMoveStart = (event: any) => {
    if (event?.originalEvent) {
      this.zoomRequest++;
      this.focus = null;
    }
  };

  isOpen(): boolean {
    return this.showPanel && this.currentIncidentRefs?.length >= 1;
  }

  drawerTitle(): string {
    if (!this.identifyItem) {
      const count = this.currentIncidentRefs?.length ?? 0;
      return `${count} ${count === 1 ? 'Result' : 'Results'}`;
    }
    return identifyTitle(this.identifyItem);
  }

  hasFullDetails(): boolean {
    const layerId: string = this.identifyItem?.layerId ?? '';
    return (
      !this.shareableLayers() ||
      layerId === 'area-restrictions' ||
      BAN_LAYER_IDS.includes(layerId)
    );
  }

  closePanel() {
    clearIdentifyOnMap();
    if (this.pinDrop) {
      getActiveMap().showFeature('pin-drop');
      this.pinDrop = false;
    }

    this.showPanel = false;
    this.allowBackToIncidentsPanel = false;
    this.identifyIncident = {};
    this.incidentLoad = null;
    this.newSelection();
    // The Drawer reports no height when it closes.
    this.placedHeight = 0;
    this.clearMarker();
    this.cdr.markForCheck();
  }

  zoomToClicked() {
    // A full-height Drawer leaves no map to fit into.
    this.drawer?.uncoverMap();
    this.zoomIn(undefined, true);
  }

  /** With ping, the item rings or flashes, so the button answers when the map is already there. */
  zoomIn(level?: number, ping = false) {
    const before = currentView();
    const zoomRequest = this.zoomRequest;
    this.actions.zoomTarget(this.identifyItem, this.identifyIncident).then((target) => {
      if (!target || zoomRequest !== this.zoomRequest) {
        return;
      }
      this.actions.cardZoomed(before);
      if (target.type === 'area') {
        this.fitFocus(ringsToExtent(target.rings));
        // The area keeps its own map colours; Zoom to marks it with a glow instead.
        highlightArea(getActiveMap());
        if (ping) {
          flashArea(getActiveMap(), target.rings);
        }
        return;
      }
      const [x, y] = target.point;
      this.fitFocus([x, y, x, y], (target.type !== 'pin' && level) || this.defaultZoomLevel);
      if (target.type === 'incident') {
        this.pingMarkerAgain();
        return;
      }
      if (target.type === 'pin') {
        // showFeature replaces the acetate each call, so the old pin goes.
        getActiveMap().showFeature('pin-drop', turf.point([x, y]), { htmlMarker: () => pinDropElement() });
        this.pinDrop = true;
      }
      if (ping) {
        pingPoint(getActiveMap(), x, y);
      }
    });
  }

  openPreviewPanel(item) {
    this.allowBackToIncidentsPanel = true;
    this.actions.cardOpened();
    this.storedIncidentRefs = this.currentIncidentRefs;
    // capture the identify panel list;
    this.identifyItem = item;
    // A stale incident would show the last fire and steer zoomIn to it.
    this.identifyIncident = null;
    this.incidentLoad = null;
    this.currentIncidentRefs = [item];
    this.cdr.markForCheck();
    this.handleLayersSelection();
  }

  onBack() {
    if (this.identifyItem) {
      this.backToIdentifyPanel();
      return;
    }
    // Back from the list leaves identify for the BC view.
    this.closePanel();
    this.actions.showBc();
  }

  backToIdentifyPanel() {
    this.newSelection();
    this.actions.backToList();
    this.allowBackToIncidentsPanel = false;
    this.handleLayersSelection(true);
  }

  enterFullDetail() {
    this.actions.openPhoneDetails(this.identifyItem);
  }

  openDriveBc() {
    window.open(this.actions.driveBcUrl(this.identifyItem), '_blank');
  }

  shareableLayers() {
    if (
      this.showPanel &&
      this.identifyItem &&
      (this.identifyItem.layerId === 'area-restrictions' ||
        this.identifyItem.layerId.includes('bans-and-prohibitions') ||
        this.identifyItem.layerId === 'closed-recreation-sites' ||
        this.identifyItem.layerId === 'drive-bc-active-events' ||
        this.identifyItem.layerId === 'protected-lands-access-restrictions' ||
        LOCAL_AUTHORITY_LAYER_IDS.includes(this.identifyItem.layerId))
    ) {
      return true;
    }
  }
}
