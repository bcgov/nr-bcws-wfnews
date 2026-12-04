import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NotDeliveredReportState } from '@app/services/rof-delivery-state';

export interface RofNotDeliveredDialogData {
  reports: NotDeliveredReportState[];
  /** One expired report with a kept copy: the user can open it on the Review page. */
  canReview?: boolean;
}

export type RofNotDeliveredDialogResult = 'review' | 'call' | 'close';

// Based on the WFNEWS-3024 approved text; the changes since then await approval.
export const ROF_NOT_DELIVERED_TEXT = {
  title: {
    one: 'Your report was not sent',
    many: 'Your reports were not sent',
  },
  expired: {
    review: 'Your device was unable to send this report, this could be due to connectivity issues.',
    one: 'Your device was unable to send this report, this could be due to connectivity issues. Please call to report.',
  },
  rejected: 'Please call to report.',
  many: 'Your device was unable to send these reports. Please call to report.',
  submittedOne: (when: string) => `A report submitted on this device ${when}.`,
  submittedMany: 'Submitted on this device:',
  action: {
    review: 'Review report',
    call: 'Call to report',
    close: 'Close',
  },
};

/** The confirm step before a kept report is discarded, from the popup or the Review page. */
export const ROF_DISCARD_CONFIRM = {
  title: 'Discard this report?',
  text: 'This report will be discarded and will not be sent.',
  confirmButton: 'Discard',
  destructive: true,
};

const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

/** "today at 9:02 AM", "yesterday at 3:14 PM" or "on Dec 2 at 3:14 PM", in device time. */
export function describeSubmitted(timestamp: number, now = Date.now()): string {
  const day = new Date(timestamp);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfYesterday.getDate() - 1);
  // Newer ICU puts a narrow no-break space before AM/PM.
  const time = timeFormat.format(day).replace(/ /g, ' ');
  if (day >= startOfToday) {
    return `today at ${time}`;
  }
  if (day >= startOfYesterday) {
    return `yesterday at ${time}`;
  }
  return `on ${dayFormat.format(day)} at ${time}`;
}

/** Tells the user that a queued Report of Fire was lost; offers a resend or the call page. */
@Component({
  selector: 'rof-not-delivered-dialog',
  templateUrl: './rof-not-delivered-dialog.component.html',
  styleUrls: [
    '../../common/permission-dialog/permission-dialog.component.scss',
    './rof-not-delivered-dialog.component.scss',
  ],
})
export class RofNotDeliveredDialogComponent {
  readonly text = ROF_NOT_DELIVERED_TEXT;

  constructor(
    private dialogRef: MatDialogRef<RofNotDeliveredDialogComponent, RofNotDeliveredDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: RofNotDeliveredDialogData,
  ) {}

  get many(): boolean {
    return this.data.reports.length > 1;
  }

  get canReview(): boolean {
    return !this.many && !!this.data.canReview;
  }

  get title(): string {
    return this.many ? this.text.title.many : this.text.title.one;
  }

  /** The single popups name the report by its time, so the user knows which one it was. */
  get submittedLine(): string {
    return this.many ? '' : this.text.submittedOne(describeSubmitted(this.data.reports[0].submittedAt));
  }

  get submittedTimes(): string[] {
    if (!this.many) {
      return [];
    }
    return this.data.reports.map((report) => {
      const when = describeSubmitted(report.submittedAt);
      return when.charAt(0).toUpperCase() + when.slice(1);
    });
  }

  // "Connectivity" is wrong when the server answered, so a rejected report gets no reason.
  get message(): string {
    if (this.many) {
      return this.text.many;
    }
    if (this.data.reports[0].reason === 'rejected') {
      return this.text.rejected;
    }
    return this.canReview ? this.text.expired.review : this.text.expired.one;
  }

  close(result: RofNotDeliveredDialogResult): void {
    this.dialogRef.close(result);
  }
}
