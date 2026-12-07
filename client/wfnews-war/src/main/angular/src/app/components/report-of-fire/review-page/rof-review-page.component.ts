import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component
} from '@angular/core';
import { ReportOfFirePage } from '@app/components/report-of-fire/report-of-fire.component';
import { LocationService } from '@app/services/location.service';
import {
  ReportOfFireService,
  ReportOfFireType,
} from '@app/services/report-of-fire-service';
import { MapConfigService } from '@app/services/map-config.service';
import { coordsToExtent } from '@app/utils/preview-map';
import * as fnv from 'fnv-plus';
import { equalsIgnoreCase } from '../../../utils';
import { drawArrow, markerElement, toLonLat } from '../rof-arrow';
import ConfigJson from '../report-of-fire.config.json';
import { ReportOfFire } from '../reportOfFireModel';
import { RoFPage } from '../rofPage';
import { formOf } from '../restore-report';
import * as turf from '@turf/turf';
import {
  ConnectivityService,
  MAP_PING_TIMEOUT_MS,
} from '@app/services/connectivity.service';
import {
  isOfflineBasemapAvailable,
  OFFLINE_BASEMAP_ID,
} from '@app/services/offline-basemap';

/** The model starts each position at [0, 0], so that value means "no position". */
function isPosition(latLon: number[] | undefined): boolean {
  return latLon?.length === 2 && !(Number(latLon[0]) === 0 && Number(latLon[1]) === 0);
}

@Component({
  selector: 'rof-review-page',
  templateUrl: './rof-review-page.component.html',
  styleUrls: ['./rof-review-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoFReviewPage extends RoFPage implements AfterViewInit {
  public reportOfFirePages: any;
  mapConfig = null;
  currentLocation: any;
  submitting: boolean = false;
  /** The last submit left the report neither at BCWS nor on the device. */
  notSaved = false;
  notSavedTitle: string;
  notSavedMessage: string;
  resendTitle: string;
  resendMessage: string;
  public constructor(
    private reportOfFirePage: ReportOfFirePage,
    private connectivityService: ConnectivityService,
    private locationService: LocationService,
    private cdr: ChangeDetectorRef,
    private reportOfFireService: ReportOfFireService,
    private mapConfigService: MapConfigService,
  ) {
    super();
  }

  ngAfterViewInit(): void {
    this.loadMap();
  }

  initialize(data: any, index: number, reportOfFire: ReportOfFire) {
    super.initialize(data, index, reportOfFire);
    this.notSavedTitle = data.notSavedTitle;
    this.notSavedMessage = data.notSavedMessage;
    this.resendTitle = data.resendTitle;
    this.resendMessage = data.resendMessage;
    this.reportOfFirePages = ConfigJson.pages;
    const pagesToRemove = [
      'first-page',
      'permissions-page',
      'callback-page',
      'compass-page',
      'distance-page',
      'infrastructure-page',
      'response-page',
      'review-page',
      'final-page',
    ];
    this.reportOfFirePages = this.reportOfFirePages.filter(
      (page) => !pagesToRemove.includes(page.id),
    );
  }

  /** The user opened a kept report from the popup. */
  get resend(): boolean {
    return !!this.reportOfFirePage.resendOf;
  }

  /** Both cases offer Call to report below the submit button. */
  get offerCall(): boolean {
    return this.notSaved || this.resend;
  }

  selectedAnswer(page: any) {
    switch (page.id) {
      case 'contact-page':
        return this.reportOfFire.consentToCall
          ? this.reportOfFire.consentToCall.charAt(0).toUpperCase() +
          this.reportOfFire.consentToCall.slice(1)
          : null;
      case 'location-page':
        return this.reportOfFire.fireLocation;
      case 'photo-page':
        return this.photoNumber();
      case 'smoke-color-page':
        return this.reportOfFire.smokeColor
          ? this.reportOfFire.smokeColor
            .map((item) => this.findLabelByValue(page.id, item))
            .join(', ')
          : null;
      case 'fire-size-page':
        return this.reportOfFire.fireSize
          ? this.findLabelByValue(page.id, this.reportOfFire.fireSize)
          : null;
      case 'response-details-page':
        //make the first letter of a string uppercase
        return this.reportOfFire.ifSignsOfResponse
          ? this.reportOfFire.ifSignsOfResponse.charAt(0).toUpperCase() +
          this.reportOfFire.ifSignsOfResponse.slice(1)
          : null;
      case 'visible-flame-page':
        return this.reportOfFire.visibleFlame
          ? this.reportOfFire.visibleFlame.charAt(0).toUpperCase() +
          this.reportOfFire.visibleFlame.slice(1)
          : null;
      case 'fire-spread-page':
        return this.reportOfFire.rateOfSpread
          ? this.findLabelByValue(page.id, this.reportOfFire.rateOfSpread)
          : null;
      case 'what-is-burning-page':
        return this.reportOfFire.burning
          ? this.reportOfFire.burning
            .map((item) => this.findLabelByValue(page.id, item))
            .join(', ')
          : null;
      case 'infrastructure-details-page':
        return this.reportOfFire.ifAssetsAtRisk
          ? this.reportOfFire.ifAssetsAtRisk.charAt(0).toUpperCase() +
          this.reportOfFire.ifAssetsAtRisk.slice(1)
          : null;
      case 'comments-page':
        return this.reportOfFire.otherInfo;
      default:
        return null;
    }
  }

  selectedAnswerPart2(page: any) {
    switch (page.id) {
      case 'contact-page':
        const phoneNumber = ('' + this.reportOfFire.phoneNumber).replace(
          /\D/g,
          '',
        );
        const match = phoneNumber.match(/^(\d{3})(\d{3})(\d{4})$/);
        // reformate to phonenumber
        if (match) {
          return (
            this.reportOfFire.fullName +
            '\n' +
            '(' +
            match[1] +
            ') ' +
            match[2] +
            '-' +
            match[3]
          );
        }
      case 'response-details-page':
        return this.reportOfFire.signsOfResponse
          ? this.reportOfFire.signsOfResponse
            .map((item) => this.findLabelByValue(page.id, item))
            .join(', ')
          : null;
      case 'infrastructure-details-page':
        return this.reportOfFire.assetsAtRisk
          ? this.reportOfFire.assetsAtRisk
            .map((item) => this.findLabelByValue(page.id, item))
            .join(', ')
          : null;
    }
  }

  twoPartsQuestions(page: any) {
    if (
      page.id === 'contact-page' &&
      this.reportOfFire.consentToCall === 'yes'
    ) {
      return true;
    } else if (
      page.id === 'response-details-page' &&
      this.reportOfFire.ifSignsOfResponse === 'yes'
    ) {
      return true;
    } else if (
      page.id === 'infrastructure-details-page' &&
      this.reportOfFire.ifAssetsAtRisk === 'yes'
    ) {
      return true;
    } else {
      return false;
    }
  }

  photoNumber() {
    let photoNumber = 0;
    if (this.reportOfFire.image1) {
      photoNumber++;
    }
    if (this.reportOfFire.image2) {
      photoNumber++;
    }
    if (this.reportOfFire.image3) {
      photoNumber++;
    }
    if (photoNumber === 0) {
      return 'Skipped';
    } else if (photoNumber === 1) {
      return photoNumber + ' photo added';
    } else {
      return photoNumber + ' photos added';
    }
  }

  /**
   * The extent holds both points; previewMapConfig caps how far it zooms in.
   * Uses the bundled offline basemap when the device has no network.
   */
  async loadMap() {
    const fire = this.reportOfFire?.fireLocation;
    if (!isPosition(fire)) {
      return;
    }

    const coords = [toLonLat(fire)];
    const here = this.reportOfFire?.currentLocation;
    if (isPosition(here)) {
      coords.push(toLonLat(here));
    }

    const online = await this.connectivityService.checkOnlineStatus(
      MAP_PING_TIMEOUT_MS,
    );
    this.mapConfig = await this.mapConfigService.getPreviewMapConfig({
      extent: coordsToExtent(coords),
      maxZoom: 18,
      // A drag on the map scrolls the page; Edit is the way to change the location.
      pan: false,
      baseMap:
        !online && isOfflineBasemapAvailable() ? OFFLINE_BASEMAP_ID : undefined,
    });
    this.cdr.markForCheck();
  }

  initMap(smk: any) {
    const fire = toLonLat(this.reportOfFire.fireLocation);

    smk.showFeature('rof-fire-location', turf.point(fire), {
      htmlMarker: () =>
        markerElement(
          'fireLocationIcon',
          '<i class="fireLocationIcon material-icons">location_searching</i>',
        ),
    });

    const here = this.reportOfFire?.currentLocation;
    if (!isPosition(here) || !this.reportOfFire.estimatedDistance) {
      return;
    }

    const start = toLonLat(here);
    smk.showFeature('rof-current-location', turf.point(start), {
      htmlMarker: () => markerElement('rof-location'),
    });

    drawArrow(smk, start, fire);
  }

  edit(pageId: string, secondStep?: boolean) {
    if (pageId === 'contact-page' && !secondStep) {
      this.reportOfFirePage.edit('callback-page');
    } else if (pageId === 'response-details-page' && !secondStep) {
      this.reportOfFirePage.edit('response-page');
    } else if (pageId === 'infrastructure-details-page' && !secondStep) {
      this.reportOfFirePage.edit('infrastructure-page');
    } else {
      this.reportOfFirePage.edit(pageId);
    }
  }

  findLabelByValue(pageId: string, valueToFind: string) {
    if (pageId && valueToFind) {
      const page = this.reportOfFirePages.find((page: { id: string }) => page.id === pageId);
      const button = page.buttons.find(
        (button: { value: string }) => button.value === valueToFind,
      );
      if (valueToFind === 'Unknown') {
        return 'Unknown';
      }
      if (button) {
        const label = button.label;
        return label;
      }
    }
  }

  /** Never throws. The report must continue with no position. */
  async useMyCurrentLocation() {
    try {
      this.currentLocation =
        await this.locationService.getCurrentLocationPromise();
    } catch (error) {
      this.currentLocation = undefined;
    }
  }

  async submitRof() {
    if (this.submitting) {
      return;
    }

    this.submitting = true;

    try {
      const rofResource: ReportOfFireType = {
        fullName: this.nullEmptyStrings(this.reportOfFire.fullName),
        phoneNumber: this.nullEmptyStrings(this.reportOfFire.phoneNumber),
        consentToCall: equalsIgnoreCase(this.reportOfFire.consentToCall, 'Yes')
          ? true
          : false,
        estimatedDistance: this.reportOfFire.estimatedDistance,
        fireLocation: this.reportOfFire.fireLocation,
        deviceLocation: this.reportOfFire.deviceLocation,
        fireSize: this.nullEmptyStrings(this.reportOfFire.fireSize),
        rateOfSpread: this.reportOfFire.rateOfSpread,
        burning: this.reportOfFire.burning,
        smokeColor: this.reportOfFire.smokeColor,
        weather: this.reportOfFire.weather,
        assetsAtRisk: this.reportOfFire.assetsAtRisk,
        signsOfResponse: this.reportOfFire.signsOfResponse,
        otherInfo: this.reportOfFire.otherInfo,
        visibleFlame: new Array<string>(this.reportOfFire.visibleFlame)
      };

      // use a modified resource object as the checksum seed to create a unique ID based on content
      // Round fireLocation coordinates to 4 decimals (approx 11m accuracy) so minor GPS drifts don't break deduplication
      const seedResource = { ...rofResource };
      if (seedResource.fireLocation && seedResource.fireLocation.length === 2) {
        seedResource.fireLocation = [
          Number(seedResource.fireLocation[0].toFixed(4)),
          Number(seedResource.fireLocation[1].toFixed(4))
        ];
      }

      let seedString = JSON.stringify(seedResource);

      if (this.reportOfFire.image1 && this.reportOfFire.image1.path) {
        seedString += this.reportOfFire.image1.path;
      }
      if (this.reportOfFire.image2 && this.reportOfFire.image2.path) {
        seedString += this.reportOfFire.image2.path;
      }
      if (this.reportOfFire.image3 && this.reportOfFire.image3.path) {
        seedString += this.reportOfFire.image3.path;
      }

      // Generate a fast 64-bit FNV-1a hash to use as the submissionID
      const uniqueID = fnv.hash(seedString, 64).hex();

      rofResource.submissionID = uniqueID;
      rofResource.submittedTimestamp = new Date().getTime().toString();
      // Dispatch must see when the fire was first reported; the server drops a repeat ID.
      const resendOf = this.reportOfFirePage.resendOf;
      if (resendOf) {
        rofResource.submissionID = resendOf.submissionID;
        rofResource.submittedTimestamp = resendOf.submittedTimestamp;
      }

      const result = await this.reportOfFireService.saveReportOfFire(
        rofResource,
        this.reportOfFire.image1,
        this.reportOfFire.image2,
        this.reportOfFire.image3,
        formOf(this.reportOfFire),
      );
      this.submitting = false;
      // Stay here, so the report is still on screen for Try again.
      this.notSaved = result === 'notSaved';
      if (!this.notSaved) {
        if (resendOf) {
          await this.reportOfFireService.markNotDeliveredResent(resendOf.submissionID);
          this.reportOfFirePage.resendOf = null;
        }
        this.reportOfFirePage.submitResult = result;
        this.next();
      }
    } catch (err) {
      // Nothing says the report was sent or saved, so the user gets the same way out.
      console.error('Report of Fire submit failed', err);
      this.submitting = false;
      this.notSaved = true;
    } finally {
      this.cdr.detectChanges();
    }
  }
  callToReport() {
    this.reportOfFirePage.openCallPage('review-page');
  }

  nullEmptyStrings(value: string) {
    return !value ? null : value;
  }

}