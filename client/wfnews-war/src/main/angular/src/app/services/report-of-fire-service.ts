import { Injectable } from '@angular/core';
import { GalleryPhoto, Photo } from '@capacitor/camera';
import { Filesystem } from '@capacitor/filesystem';
import { AppConfigService } from '@wf1/core-ui';
import ExifReader from 'exifreader';
import * as P from 'piexifjs';
import { LocalStorageService } from './local-storage-service';
import { OfflineReport, OfflineReportQueueService } from './offline-report-queue.service';
import { ConnectivityService } from '@app/services/connectivity.service';
import { NativeReportSenderService, OFFLINE_REPORT_MAX_AGE_MS } from './native-report-sender.service';
import {
  isPermanentFailure,
  NotDeliveredReason,
  NotDeliveredReportState,
  RofDeliveryState,
  SentHow,
  SentReportState,
} from './rof-delivery-state';

export interface ReportOfFireType {
  fullName?: string;
  phoneNumber?: string;
  consentToCall?: boolean;
  estimatedDistance?: number;
  fireLocation?: number[];
  deviceLocation?: number[];
  fireSize?: string;
  rateOfSpread?: string;
  burning?: string[];
  smokeColor?: string[];
  weather?: string[];
  assetsAtRisk?: string[];
  signsOfResponse?: string[];
  otherInfo?: string;
  submittedTimestamp?: string;
  visibleFlame?: string[];
  submissionID?: string;
  image1?: Photo | GalleryPhoto;
  image2?: Photo | GalleryPhoto;
  image3?: Photo | GalleryPhoto;
}

/** What the user's report became at submit: at BCWS, in the Offline Queue, or neither. */
export type RofSubmitResult = 'sent' | 'queued' | 'notSaved';

@Injectable({
  providedIn: 'root',
})
export class ReportOfFireService {
  longitude: number;
  latitude: number;
  isSyncing: boolean = false;

  constructor(
    private appConfigService: AppConfigService,
    private connectivityService: ConnectivityService,
    private offlineReportQueue: OfflineReportQueueService,
    private localStorageService: LocalStorageService,
    private nativeReportSender: NativeReportSenderService,
  ) { }

  async saveReportOfFire(
    reportOfFire: ReportOfFireType,
    image1: Photo | GalleryPhoto,
    image2: Photo | GalleryPhoto,
    image3: Photo | GalleryPhoto,
    form?: string,
  ): Promise<RofSubmitResult> {
    const rofUrl = this.appConfigService.getConfig().rest['fire-report-api'];
    const resource = JSON.stringify(reportOfFire);
    // if the device's location is not populated use the fire location to set image GPS coordinates
    if (reportOfFire?.deviceLocation) {
      this.latitude = reportOfFire.deviceLocation[0];
      this.longitude = reportOfFire.deviceLocation[1];
    } else if (reportOfFire?.fireLocation) {
      this.latitude = reportOfFire.fireLocation[0];
      this.longitude = reportOfFire.fireLocation[1];
    }

    const formData = new FormData();
    formData.append('resource', resource);

    if (image1) {
      formData.append('image1', await this.convertToBase64(image1));
    }
    if (image2) {
      formData.append('image2', await this.convertToBase64(image2));
    }
    if (image3) {
      formData.append('image3', await this.convertToBase64(image3));
    }

    let online = true;
    try {
      online = await this.connectivityService.checkOnlineStatus();
    } catch (error) {
      console.error('Error checking online status for ROF submission', error);
    }
    if (!online) {
      return this.queue(formData, form);
    }

    let response: Response;
    try {
      response = await fetch(rofUrl, {
        method: 'POST',
        body: formData,
      });
    } catch (error) {
      console.error('Report of Fire send failed', error);
      return this.queue(formData, form);
    }

    if (!response.ok) {
      return this.queue(formData, form);
    }

    // A retry of a queued report must not be sent again by Sync.
    if (reportOfFire?.submissionID) {
      await this.offlineReportQueue
        .remove(reportOfFire.submissionID)
        .catch((error) => console.error('Error removing sent report from the queue', error));
      await this.nativeReportSender.cancel(reportOfFire.submissionID);
      this.recordSent(reportOfFire.submissionID, Number(reportOfFire.submittedTimestamp) || Date.now(), 'direct');
    }
    return 'sent';
  }

  // notSaved means the report is neither at BCWS nor on the device.
  private async queue(formData: FormData, form?: string): Promise<RofSubmitResult> {
    try {
      await this.submitToStorage(formData, form);
      return 'queued';
    } catch (error) {
      console.error('Report of Fire queue write failed', error);
      return 'notSaved';
    }
  }

  async blobToBase64(url): Promise<string> {
    return new Promise(async (resolve, _) => {
      // do a request to the blob uri
      const response = await fetch(url);

      // response has a method called .blob() to get the blob file
      const blob = await response.blob();

      // instantiate a file reader
      const fileReader = new FileReader();

      // read the file
      fileReader.readAsDataURL(blob);

      fileReader.onloadend = () => {
        resolve(fileReader.result as string); // Here is the base64 string
      };
    });
  }

  async convertToBase64(image: Photo | GalleryPhoto) {
    let base64;
    let content;
    let mimeType;
    try {
      if (image.path) {
        // read binary data (base64 encoded) from plugins that return File URIs, such as
        // the Camera.
        const file = await Filesystem.readFile({
          path: image.path,
        });
        content = file.data;

        // Filesystem.readFile returns just the content of the base64 string. Detect mimeType from content
        const identifier = content.charAt(0);
        switch (identifier) {
          case '/':
            mimeType = 'jpg';
            break;
          case 'i':
            mimeType = 'png';
            break;
          case 'R':
            mimeType = 'gif';
            break;
          case 'U':
            mimeType = 'webp';
            break;
          default:
            mimeType = 'jpg';
            break;
        }

        base64 = 'data:image/' + mimeType + ';base64,' + content;
      }

      // if the webPath is already a base64 string, return it
      else if (image?.webPath?.startsWith('data:image')) {
        base64 = image.webPath;
      }
      // if it does not have base64 string convert it to one
      else if (image.webPath) {
        base64 = await this.blobToBase64(image.webPath);
      }
      // if it does not have a webPath return the dataUrl which should be a base64 string
      else {
        image = image as Photo;
        if (image.dataUrl) {
          base64 = image.dataUrl;
        }
      }

      // if not a JPG, metadata will be checked in notifications api and lat/long will be added if not present.
      if (base64?.startsWith('data:image/jpeg')) {
        base64 = await this.checkExifGPS(base64);
      }
    } catch (error) {
      console.error('Error converting image to base64 string', error);
    }

    return base64;
  }

  async submitOfflineReportToServer(offlineReport: OfflineReport): Promise<any> {
    // The photos are already base64 text from the first submit.
    const rofUrl = this.appConfigService.getConfig().rest['fire-report-api'];
    const formData = new FormData();
    if (offlineReport.resource) {
      formData.append('resource', offlineReport.resource);
    }
    if (offlineReport.image1) {
      formData.append('image1', offlineReport.image1);
    }
    if (offlineReport.image2) {
      formData.append('image2', offlineReport.image2);
    }
    if (offlineReport.image3) {
      formData.append('image3', offlineReport.image3);
    }

    try {
      const response = await fetch(rofUrl, {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        return { success: true, status: response.status, message: 'Report submitted successfully' };
      } else {
        return { success: false, status: response.status, message: JSON.stringify(response) };
      }
    } catch (error) {
      return {
        success: false,
        message: 'An error occurred while submitting the report',
      };
    }
  }

  async submitToStorage(formData: FormData, form?: string) {
    const fields: Record<string, string> = {};
    formData.forEach((value, key) => (fields[key] = value as string));
    const resource = fields.resource ? JSON.parse(fields.resource) : {};
    const queuedTimestamp = Date.now();
    const item: OfflineReport = {
      submissionID: resource.submissionID || `local-${queuedTimestamp}`,
      queuedTimestamp,
      syncAttempts: 0,
      resource: fields.resource,
      image1: fields.image1,
      image2: fields.image2,
      image3: fields.image3,
      form,
    };
    await this.offlineReportQueue.add(item);
    await this.nativeReportSender.enqueue(item, item.queuedTimestamp);
  }

  // The native uploader sent these with the app closed. Record them first, so a failed
  // remove still leaves Sync a reason to skip them.
  async removeNativeSent(): Promise<void> {
    const sent = await this.nativeReportSender.takeSent();
    if (!sent.length) {
      return;
    }
    const sentIds = this.getSentSubmissionIds();
    sentIds.push(...sent.filter((id) => !sentIds.includes(id)));
    this.localStorageService.saveData(SENT_SUBMISSION_IDS_KEY, JSON.stringify(sentIds));
    const queue = await this.offlineReportQueue.list();
    for (const id of sent) {
      const item = queue.find((queued) => queued.submissionID === id);
      if (item) {
        this.recordSent(id, submittedTimestampOf(item), 'background');
      }
      await this.offlineReportQueue.remove(id);
    }
  }

  // For the diagnostics page. Read only: it must not take the native sent list from Sync.
  async deliveryState(): Promise<RofDeliveryState> {
    const native = this.nativeReportSender.isAvailable() ? await this.nativeReportSender.pending() : null;
    const queue = await this.offlineReportQueue.list();
    return {
      queue: queue.map((item) => ({
        submissionID: item.submissionID,
        submittedAt: submittedTimestampOf(item),
        syncAttempts: item.syncAttempts,
        nativeHeld: native ? native.includes(item.submissionID) : null,
      })),
      recentSent: this.getRecentSent(),
      notDelivered: this.getNotDelivered(),
    };
  }

  // Times and how only, for the diagnostics; the sent ID list alone has no dates.
  private recordSent(submissionID: string, submittedAt: number, how: SentHow): void {
    const recent = this.getRecentSent().filter((item) => item.submissionID !== submissionID);
    recent.push({ submissionID, submittedAt, sentAt: Date.now(), how });
    this.localStorageService.saveData(RECENT_SENT_KEY, JSON.stringify(recent.slice(-RECENT_SENT_MAX)));
  }

  /** The lost reports that no popup has shown yet. */
  unnotifiedNotDelivered(): NotDeliveredReportState[] {
    return this.getNotDelivered().filter((item) => !item.notified);
  }

  /** Close on the popup or the Review page. The next Sync deletes the kept copy. */
  discardNotDelivered(submissionIDs: string[]): void {
    this.changeNotDelivered(submissionIDs, { notified: true, discarded: true });
  }

  /** The kept copy is back in the queue or at BCWS, so it goes now. */
  async markNotDeliveredResent(submissionID: string): Promise<void> {
    this.changeNotDelivered([submissionID], { notified: true, resent: true, kept: false });
    await this.offlineReportQueue
      .removeKept(submissionID)
      .catch((error) => console.error('Error removing kept report', error));
  }

  keptReport(submissionID: string): Promise<OfflineReport | undefined> {
    return this.offlineReportQueue.kept(submissionID);
  }

  private changeNotDelivered(submissionIDs: string[], change: Partial<NotDeliveredReportState>): void {
    const all = this.getNotDelivered().map((item) =>
      submissionIDs.includes(item.submissionID) ? { ...item, ...change } : item,
    );
    this.localStorageService.saveData(NOT_DELIVERED_KEY, JSON.stringify(all));
  }

  // No name, phone or photo: anyone with the phone can open the diagnostics.
  private recordNotDelivered(item: OfflineReport, reason: NotDeliveredReason, kept = false): void {
    const all = this.getNotDelivered().filter((entry) => entry.submissionID !== item.submissionID);
    all.push({
      submissionID: item.submissionID,
      submittedAt: submittedTimestampOf(item),
      lostAt: Date.now(),
      reason,
      notified: false,
      kept,
    });
    this.localStorageService.saveData(NOT_DELIVERED_KEY, JSON.stringify(all.slice(-NOT_DELIVERED_MAX)));
  }

  private getNotDelivered(): NotDeliveredReportState[] {
    try {
      const parsed = JSON.parse(this.localStorageService.getData(NOT_DELIVERED_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private getRecentSent(): SentReportState[] {
    try {
      const parsed = JSON.parse(this.localStorageService.getData(RECENT_SENT_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  // Covers a report queued before the native uploader, or one whose native copy is gone.
  async handQueueToNative(): Promise<void> {
    const pending = await this.nativeReportSender.pending();
    for (const item of await this.offlineReportQueue.list()) {
      if (!pending.includes(item.submissionID)) {
        await this.nativeReportSender.enqueue(item, item.queuedTimestamp);
      }
    }
  }

  // could not seem to get this to work for non-JPEG, those will be handled in notifications api.
  async checkExifGPS(base64: string) {
    try {
      const tags = await ExifReader.load(base64);
      // if the base64 string already has GPS metadata return it
      if (tags && tags.GPSLongitude && tags.GPSLatitude) {
        return base64;
      } else {
        // add GPS metadata if not present
        const gps = {};
        gps[P.GPSIFD.GPSLatitudeRef] = this.latitude < 0 ? 'S' : 'N';
        gps[P.GPSIFD.GPSLatitude] = P.GPSHelper.degToDmsRational(this.latitude);
        gps[P.GPSIFD.GPSLongitudeRef] = this.longitude < 0 ? 'W' : 'E';
        gps[P.GPSIFD.GPSLongitude] = P.GPSHelper.degToDmsRational(
          this.longitude,
        );
        const exifObj = { GPS: gps };
        const exifbytes = P.dump(exifObj);
        const exifModified = P.insert(exifbytes, base64);
        return exifModified;
      }
    } catch (err) {
      console.error('Error checking exif: ' + err);
    }
  }

  async syncDataWithServer(): Promise<void> {
    if (this.isSyncing) {
      return;
    }

    this.isSyncing = true;

    try {
      const queue = await this.offlineReportQueue.list();
      const sentIds = this.getSentSubmissionIds();

      for (const item of queue) {
        if (sentIds.includes(item.submissionID)) {
          await this.offlineReportQueue.remove(item.submissionID);
          await this.nativeReportSender.cancel(item.submissionID);
          continue;
        }

        const submitResponse = await this.submitOfflineReportToServer(item);
        if (submitResponse.success) {
          await this.offlineReportQueue.remove(item.submissionID);
          await this.nativeReportSender.cancel(item.submissionID);
          this.recordSent(item.submissionID, submittedTimestampOf(item), 'sync');
          sentIds.push(item.submissionID);
          this.localStorageService.saveData(SENT_SUBMISSION_IDS_KEY, JSON.stringify(sentIds));
        } else if (isPermanentFailure(submitResponse.status)) {
          console.error(`Report of Fire ${item.submissionID} rejected with HTTP ${submitResponse.status}`);
          await this.offlineReportQueue.remove(item.submissionID);
          await this.nativeReportSender.cancel(item.submissionID);
          this.recordNotDelivered(item, 'rejected');
        } else {
          await this.offlineReportQueue.markAttempt(item.submissionID);
        }
      }
    } catch (error) {
      console.error('Sync failed:', error);
    } finally {
      this.isSyncing = false;
    }
  }

  // The clock is the queue time, so a resend gets a new 24 hours; the server still sees the original time.
  async removeInvalidOfflineRoF() {
    try {
      const queue = await this.offlineReportQueue.list();
      for (const item of queue) {
        if (this.invalidTimestamp(String(item.queuedTimestamp))) {
          console.error(`Report of Fire ${item.submissionID} expired unsent`);
          const kept = await this.offlineReportQueue.keep(item).then(
            () => true,
            (error) => (console.error('Error keeping expired report', error), false),
          );
          this.recordNotDelivered(item, 'expired', kept);
          await this.offlineReportQueue.remove(item.submissionID);
          await this.nativeReportSender.cancel(item.submissionID);
        }
      }
      await this.removeDiscardedKept();
    } catch (error) {
      console.error('Error removing invalid RoF data:', error);
    }
  }

  // A copy with no record left (the list holds 10) has no popup to reach it.
  private async removeDiscardedKept(): Promise<void> {
    const records = this.getNotDelivered();
    for (const item of await this.offlineReportQueue.listKept()) {
      const record = records.find((entry) => entry.submissionID === item.submissionID);
      if (!record || record.discarded || !record.kept) {
        await this.offlineReportQueue.removeKept(item.submissionID);
      }
    }
  }

  // Before the queue this was a comma-separated string, and includes() matched part of an ID.
  private getSentSubmissionIds(): string[] {
    const stored = this.localStorageService.getData(SENT_SUBMISSION_IDS_KEY);
    if (!stored) {
      return [];
    }
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // The old comma-separated form.
    }
    return stored.split(',').map((id) => id.trim()).filter((id) => id);
  }

  invalidTimestamp(timestamp: string): boolean {
    const now = new Date().getTime();
    const submittedTimestamp = Number(timestamp);
    return now - submittedTimestamp > OFFLINE_REPORT_MAX_AGE_MS;
  }
}

const SENT_SUBMISSION_IDS_KEY = 'submissionIDList';
const RECENT_SENT_KEY = 'rofRecentSent';
const RECENT_SENT_MAX = 10;
const NOT_DELIVERED_KEY = 'rofNotDelivered';
const NOT_DELIVERED_MAX = 10;

function submittedTimestampOf(item: OfflineReport): number {
  try {
    const submitted = Number(JSON.parse(item.resource)?.submittedTimestamp);
    if (submitted) {
      return submitted;
    }
  } catch {
    // An unreadable resource falls back to the queue time.
  }
  return item.queuedTimestamp;
}
