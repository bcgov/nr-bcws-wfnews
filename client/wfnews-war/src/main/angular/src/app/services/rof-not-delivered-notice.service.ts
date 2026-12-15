import { Injectable, NgZone } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { NavigationEnd, Router } from '@angular/router';
import {
  ConfirmationDialogComponent,
  confirmationDialogConfig,
} from '@app/components/common/confirmation-dialog/confirmation-dialog.component';
import { noticeDialogConfig } from '@app/components/common/notice-dialog/notice-dialog.component';
import {
  ROF_DISCARD_CONFIRM,
  RofNotDeliveredDialogComponent,
  RofNotDeliveredDialogData,
  RofNotDeliveredDialogResult,
} from '@app/components/report-of-fire/not-delivered-dialog/rof-not-delivered-dialog.component';
import { ResourcesRoutes } from '@app/utils';
import { filter } from 'rxjs/operators';
import { ReportOfFireService } from './report-of-fire-service';
import { NotDeliveredReportState } from './rof-delivery-state';

/** Shows the popup for queued reports that were lost, one time for each report. */
@Injectable({
  providedIn: 'root',
})
export class RofNotDeliveredNotice {
  private open = false;

  constructor(
    private reportOfFireService: ReportOfFireService,
    private dialog: MatDialog,
    private router: Router,
    private zone: NgZone,
  ) {}

  /** A popup held back during a report shows when the user leaves Report of Fire. */
  start(): void {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.check());
  }

  check(): void {
    // A popup in the middle of a new report would cost the user their place.
    if (this.open || this.inReportOfFire()) {
      return;
    }
    const reports = this.reportOfFireService.unnotifiedNotDelivered();
    if (!reports.length) {
      return;
    }
    // A popup holds one Review button, so only a report lost by itself gets one.
    const canReview = reports.length === 1 && reports[0].reason === 'expired' && !!reports[0].kept;
    this.open = true;
    // Sync runs from timers and plugin events outside the Angular zone.
    this.zone.run(() => {
      this.dialog
        .open<RofNotDeliveredDialogComponent, RofNotDeliveredDialogData, RofNotDeliveredDialogResult>(
          RofNotDeliveredDialogComponent,
          { ...noticeDialogConfig, disableClose: true, data: { reports, canReview } },
        )
        .afterClosed()
        .subscribe((result) => (canReview ? this.afterReviewPopup(reports[0], result) : this.afterCallPopup(reports, result)));
    });
  }

  // Review leaves the report unnotified: if the user never finishes, the popup comes back.
  private afterReviewPopup(report: NotDeliveredReportState, result: RofNotDeliveredDialogResult): void {
    if (result === 'review') {
      this.open = false;
      this.router.navigate([ResourcesRoutes.ROF], { queryParams: { resend: report.submissionID } });
      return;
    }
    this.dialog
      .open(ConfirmationDialogComponent, { ...confirmationDialogConfig, data: ROF_DISCARD_CONFIRM })
      .afterClosed()
      .subscribe((answer) => {
        this.open = false;
        if (answer?.confirm) {
          this.reportOfFireService.discardNotDelivered([report.submissionID]);
        } else {
          this.check();
        }
      });
  }

  private afterCallPopup(reports: NotDeliveredReportState[], result: RofNotDeliveredDialogResult): void {
    // Any kept copy goes too: this popup offers no way back to it.
    this.reportOfFireService.discardNotDelivered(reports.map((report) => report.submissionID));
    this.open = false;
    if (result === 'call') {
      this.router.navigate([ResourcesRoutes.ROF], { queryParams: { page: 'call-page' } });
    }
  }

  private inReportOfFire(): boolean {
    return this.router.url.split('?')[0] === '/' + ResourcesRoutes.ROF;
  }
}
