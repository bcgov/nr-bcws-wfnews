import { NgZone } from '@angular/core';
import { NavigationEnd } from '@angular/router';
import { ConfirmationDialogComponent } from '@app/components/common/confirmation-dialog/confirmation-dialog.component';
import {
  ROF_DISCARD_CONFIRM,
  RofNotDeliveredDialogComponent,
} from '@app/components/report-of-fire/not-delivered-dialog/rof-not-delivered-dialog.component';
import { Subject } from 'rxjs';
import { NotDeliveredReason, NotDeliveredReportState } from './rof-delivery-state';
import { RofNotDeliveredNotice } from './rof-not-delivered-notice.service';

function lost(submissionID: string, reason: NotDeliveredReason = 'rejected', kept = false): NotDeliveredReportState {
  return { submissionID, submittedAt: 1, lostAt: 2, reason, notified: false, kept };
}

describe('RofNotDeliveredNotice', () => {
  let stored: NotDeliveredReportState[];
  let popupClosed: Subject<string>;
  let confirmClosed: Subject<{ confirm: boolean }>;
  let dialog: { open: jasmine.Spy };
  let router: { url: string; events: Subject<unknown>; navigate: jasmine.Spy };
  let notice: RofNotDeliveredNotice;

  beforeEach(() => {
    stored = [];
    dialog = {
      open: jasmine.createSpy('open').and.callFake((component) => {
        if (component === ConfirmationDialogComponent) {
          confirmClosed = new Subject();
          return { afterClosed: () => confirmClosed };
        }
        popupClosed = new Subject();
        return { afterClosed: () => popupClosed };
      }),
    };
    router = { url: '/dashboard', events: new Subject(), navigate: jasmine.createSpy('navigate') };
    const rof = {
      unnotifiedNotDelivered: () => stored.filter((item) => !item.notified),
      discardNotDelivered: (ids: string[]) =>
        (stored = stored.map((item) => (ids.includes(item.submissionID) ? { ...item, notified: true, discarded: true } : item))),
    };
    const zone = { run: (fn: () => unknown) => fn() } as NgZone;
    notice = new RofNotDeliveredNotice(rof as any, dialog as any, router as any, zone);
  });

  function popupData() {
    const call = dialog.open.calls.all().filter((c) => c.args[0] === RofNotDeliveredDialogComponent).pop();
    return call.args[1].data;
  }

  function popupCount() {
    return dialog.open.calls.all().filter((c) => c.args[0] === RofNotDeliveredDialogComponent).length;
  }

  it('opens no popup when no report was lost', () => {
    stored = [{ ...lost('a'), notified: true }];

    notice.check();

    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('shows each lost report one time', () => {
    stored = [lost('a'), lost('b')];

    notice.check();
    expect(popupData().reports.map((r) => r.submissionID)).toEqual(['a', 'b']);

    popupClosed.next('close');
    notice.check();

    expect(popupCount()).toBe(1);
    expect(stored.every((item) => item.notified)).toBe(true);
  });

  it('opens one popup while one is on screen', () => {
    stored = [lost('a')];

    notice.check();
    notice.check();

    expect(popupCount()).toBe(1);
  });

  it('opens the call page on Call to report', () => {
    stored = [lost('a')];

    notice.check();
    popupClosed.next('call');

    expect(router.navigate).toHaveBeenCalledWith(['reportOfFire'], { queryParams: { page: 'call-page' } });
  });

  it('waits until the user leaves Report of Fire', () => {
    stored = [lost('a')];
    router.url = '/reportOfFire';
    notice.start();

    notice.check();
    expect(dialog.open).not.toHaveBeenCalled();

    router.url = '/dashboard';
    router.events.next(new NavigationEnd(1, '/dashboard', '/dashboard'));

    expect(popupCount()).toBe(1);
  });

  describe('with one expired report kept for a resend', () => {
    beforeEach(() => (stored = [lost('a', 'expired', true)]));

    it('offers Review report', () => {
      notice.check();

      expect(popupData().canReview).toBe(true);
    });

    it('opens the kept report and leaves it unnotified, so an unfinished review shows the popup again', () => {
      notice.check();
      popupClosed.next('review');

      expect(router.navigate).toHaveBeenCalledWith(['reportOfFire'], { queryParams: { resend: 'a' } });
      expect(stored[0].notified).toBe(false);
    });

    it('asks before Close discards the report', () => {
      notice.check();
      popupClosed.next('close');

      expect(dialog.open).toHaveBeenCalledWith(ConfirmationDialogComponent, jasmine.objectContaining({ data: ROF_DISCARD_CONFIRM }));
      expect(stored[0].discarded).toBeUndefined();

      confirmClosed.next({ confirm: true });

      expect(stored[0].discarded).toBe(true);
      expect(stored[0].notified).toBe(true);
    });

    it('shows the popup again on Cancel', () => {
      notice.check();
      popupClosed.next('close');
      confirmClosed.next({ confirm: false });

      expect(popupCount()).toBe(2);
      expect(stored[0].notified).toBe(false);
    });
  });

  it('offers only a call for more than one report, and discards any kept copy', () => {
    stored = [lost('a', 'expired', true), lost('b', 'expired', true)];

    notice.check();
    expect(popupData().canReview).toBe(false);
    popupClosed.next('close');

    expect(dialog.open).not.toHaveBeenCalledWith(ConfirmationDialogComponent, jasmine.anything());
    expect(stored.every((item) => item.discarded)).toBe(true);
  });

  it('offers only a call for an expired report with no kept copy', () => {
    stored = [lost('a', 'expired', false)];

    notice.check();

    expect(popupData().canReview).toBe(false);
  });
});
