import { GalleryPhoto } from '@capacitor/camera';
import { OfflineReport } from '@app/services/offline-report-queue.service';
import { ReportOfFireType } from '@app/services/report-of-fire-service';
import { ReportOfFire } from './reportOfFireModel';

/** The wizard answers to store with a queued report. Photos travel as base64 beside it. */
export function formOf(report: ReportOfFire): string {
  const { image1, image2, image3, ...answers } = report;
  return JSON.stringify(answers);
}

/** Fills a new model from a kept report, for a resend from the Review page. */
export function restoreReport(item: OfflineReport): ReportOfFire {
  const report = new ReportOfFire();
  const form = parse<Partial<ReportOfFire>>(item.form);
  if (form) {
    Object.assign(report, form);
  } else {
    // A report queued before the form was stored: the resource holds most answers.
    Object.assign(report, fromResource(parse<ReportOfFireType>(item.resource) ?? {}));
  }
  report.image1 = photoOf(item.image1);
  report.image2 = photoOf(item.image2);
  report.image3 = photoOf(item.image3);
  return report;
}

/** The ID and time the server must see again, so dispatch knows how old the report is. */
export function originalIdentity(item: OfflineReport): { submissionID: string; submittedTimestamp: string } {
  const resource = parse<ReportOfFireType>(item.resource);
  return {
    submissionID: resource?.submissionID || item.submissionID,
    submittedTimestamp: resource?.submittedTimestamp || String(item.queuedTimestamp),
  };
}

function fromResource(resource: ReportOfFireType): Partial<ReportOfFire> {
  const assetsAtRisk = resource.assetsAtRisk ?? [];
  const signsOfResponse = resource.signsOfResponse ?? [];
  return {
    consentToCall: resource.consentToCall ? 'yes' : 'no',
    fullName: resource.fullName ?? '',
    phoneNumber: resource.phoneNumber ?? '',
    estimatedDistance: resource.estimatedDistance ?? 0,
    fireLocation: resource.fireLocation ?? [0, 0],
    deviceLocation: resource.deviceLocation ?? [0, 0],
    currentLocation: resource.deviceLocation ?? [0, 0],
    fireSize: resource.fireSize ?? '',
    rateOfSpread: resource.rateOfSpread ?? '',
    visibleFlame: resource.visibleFlame?.[0] ?? '',
    burning: resource.burning ?? [],
    smokeColor: resource.smokeColor ?? [],
    weather: resource.weather ?? [],
    assetsAtRisk,
    ifAssetsAtRisk: assetsAtRisk.length ? 'yes' : '',
    signsOfResponse,
    ifSignsOfResponse: signsOfResponse.length ? 'yes' : '',
    otherInfo: resource.otherInfo ?? '',
  };
}

// The submit reads a data URL webPath as the photo itself (convertToBase64).
function photoOf(base64?: string): GalleryPhoto | undefined {
  if (!base64) {
    return undefined;
  }
  const format = /^data:image\/(\w+)/.exec(base64)?.[1] ?? 'jpeg';
  return { webPath: base64, format };
}

function parse<T>(json?: string): T | undefined {
  if (!json) {
    return undefined;
  }
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}
