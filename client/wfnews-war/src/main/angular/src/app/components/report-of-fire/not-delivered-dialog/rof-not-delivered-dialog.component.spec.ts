import { NotDeliveredReason } from '@app/services/rof-delivery-state';
import {
  describeSubmitted,
  RofNotDeliveredDialogComponent,
  ROF_NOT_DELIVERED_TEXT as TEXT,
} from './rof-not-delivered-dialog.component';

const NOW = new Date(2026, 11, 4, 10, 0).getTime();

function dialogFor(reasons: NotDeliveredReason[], canReview = false, submittedAt = NOW - 60_000) {
  const ref = { close: jasmine.createSpy('close') };
  const reports = reasons.map((reason, i) => ({ submissionID: `r${i}`, submittedAt, lostAt: 2, reason, notified: false }));
  return { dialog: new RofNotDeliveredDialogComponent(ref as any, { reports, canReview }), ref };
}

describe('RofNotDeliveredDialogComponent', () => {
  it('offers Review report for one kept expired report, with no call sentence', () => {
    const { dialog } = dialogFor(['expired'], true);

    expect(dialog.title).toBe('Your report was not sent');
    expect(dialog.canReview).toBe(true);
    expect(dialog.message).toBe('Your device was unable to send this report, this could be due to connectivity issues.');
  });

  it('asks for a call for an expired report with no kept copy', () => {
    const { dialog } = dialogFor(['expired']);

    expect(dialog.canReview).toBe(false);
    expect(dialog.message).toBe(TEXT.expired.one);
  });

  it('gives a rejected report no reason, only the call', () => {
    const { dialog } = dialogFor(['rejected']);

    expect(dialog.message).toBe('Please call to report.');
  });

  it('names a single report by the time it was submitted on this device', () => {
    const { dialog } = dialogFor(['rejected']);

    expect(dialog.submittedLine).toMatch(/^A report submitted on this device (today|yesterday|on .+) at .+\.$/);
  });

  it('lists the times and offers only a call for more than one report', () => {
    const { dialog } = dialogFor(['expired', 'rejected'], true);

    expect(dialog.title).toBe(TEXT.title.many);
    expect(dialog.message).toBe('Your device was unable to send these reports. Please call to report.');
    expect(dialog.canReview).toBe(false);
    expect(dialog.submittedLine).toBe('');
    expect(dialog.submittedTimes.length).toBe(2);
    expect(dialog.submittedTimes[0]).toMatch(/^[A-Z]/);
  });

  it('closes with the button the user tapped', () => {
    const { dialog, ref } = dialogFor(['expired'], true);

    dialog.close('review');

    expect(ref.close).toHaveBeenCalledWith('review');
  });
});

describe('describeSubmitted', () => {
  it('says today, yesterday or the date', () => {
    expect(describeSubmitted(new Date(2026, 11, 4, 9, 2).getTime(), NOW)).toBe('today at 9:02 AM');
    expect(describeSubmitted(new Date(2026, 11, 3, 15, 14).getTime(), NOW)).toBe('yesterday at 3:14 PM');
    expect(describeSubmitted(new Date(2026, 11, 1, 15, 14).getTime(), NOW)).toBe('on Dec 1 at 3:14 PM');
  });
});
