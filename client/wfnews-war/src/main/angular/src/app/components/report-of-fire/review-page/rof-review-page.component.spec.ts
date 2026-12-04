import { RofSubmitResult } from '@app/services/report-of-fire-service';
import { ReportOfFire } from '../reportOfFireModel';
import { RoFReviewPage } from './rof-review-page.component';

function makePage(save: () => Promise<RofSubmitResult>) {
  const host = {
    submitResult: undefined as RofSubmitResult,
    resendOf: null as { submissionID: string; submittedTimestamp: string } | null,
    openCallPage: jasmine.createSpy('openCallPage'),
  };
  const service = {
    saveReportOfFire: jasmine.createSpy('saveReportOfFire').and.callFake(save),
    markNotDeliveredResent: jasmine.createSpy('markNotDeliveredResent').and.callFake(async () => undefined),
  };
  const page = new RoFReviewPage(
    host as any,
    {} as any,
    {} as any,
    { detectChanges: () => undefined } as any,
    service as any,
    {} as any,
  );
  page.reportOfFire = new ReportOfFire();
  page.next = jasmine.createSpy('next');
  return { page, host, service };
}

describe('RoFReviewPage.submitRof', () => {
  for (const result of ['sent', 'queued'] as RofSubmitResult[]) {
    it(`moves on to the Confirmation Page with ${result}`, async () => {
      const { page, host } = makePage(async () => result);

      await page.submitRof();

      expect(host.submitResult).toBe(result);
      expect(page.next).toHaveBeenCalledTimes(1);
      expect(page.notSaved).toBe(false);
    });
  }

  it('stays on the Review page when the report is not saved', async () => {
    const { page, host, service } = makePage(async () => 'notSaved');

    await page.submitRof();

    expect(service.saveReportOfFire).toHaveBeenCalledTimes(1);
    expect(page.notSaved).toBe(true);
    expect(page.next).not.toHaveBeenCalled();
    expect(host.submitResult).toBeUndefined();
  });

  it('stays on the Review page when the submit throws', async () => {
    const { page, service } = makePage(() => Promise.reject(new Error('boom')));
    spyOn(console, 'error');

    await page.submitRof();

    expect(service.saveReportOfFire).toHaveBeenCalledTimes(1);
    expect(page.notSaved).toBe(true);
    expect(page.next).not.toHaveBeenCalled();
  });

  it('moves on when Try again sends the report', async () => {
    let answer: RofSubmitResult = 'notSaved';
    const { page, host } = makePage(async () => answer);
    await page.submitRof();

    answer = 'sent';
    await page.submitRof();

    expect(page.notSaved).toBe(false);
    expect(host.submitResult).toBe('sent');
    expect(page.next).toHaveBeenCalledTimes(1);
  });

  it('opens the call page with a way back to the review', () => {
    const { page, host } = makePage(async () => 'sent');

    page.callToReport();

    expect(host.openCallPage).toHaveBeenCalledWith('review-page');
  });
});

describe('RoFReviewPage resend of a kept report', () => {
  function resendPage(save: () => Promise<RofSubmitResult>) {
    const made = makePage(save);
    made.host.resendOf = { submissionID: 'orig-id', submittedTimestamp: '1000' };
    return made;
  }

  it('sends the original Submission ID and time, so dispatch sees how old it is', async () => {
    const { page, service } = resendPage(async () => 'sent');

    await page.submitRof();

    const [resource] = service.saveReportOfFire.calls.mostRecent().args;
    expect(resource.submissionID).toBe('orig-id');
    expect(resource.submittedTimestamp).toBe('1000');
  });

  for (const result of ['sent', 'queued'] as RofSubmitResult[]) {
    it(`drops the kept copy once the resend is ${result}`, async () => {
      const { page, host, service } = resendPage(async () => result);

      await page.submitRof();

      expect(service.markNotDeliveredResent).toHaveBeenCalledWith('orig-id');
      expect(host.resendOf).toBeNull();
      expect(page.next).toHaveBeenCalledTimes(1);
    });
  }

  it('keeps the kept copy when the resend is not saved', async () => {
    const { page, host, service } = resendPage(async () => 'notSaved');

    await page.submitRof();

    expect(service.markNotDeliveredResent).not.toHaveBeenCalled();
    expect(host.resendOf).not.toBeNull();
  });

  it('offers Call to report below Submit Report', () => {
    const { page } = resendPage(async () => 'sent');

    expect(page.resend).toBe(true);
    expect(page.offerCall).toBe(true);
  });

  it('stores the answers without photos with the report', async () => {
    const { page, service } = makePage(async () => 'queued');
    page.reportOfFire.fireSize = 'small';
    page.reportOfFire.image1 = { webPath: 'data:image/jpeg;base64,AAAA', format: 'jpeg' };

    await page.submitRof();

    const form = service.saveReportOfFire.calls.mostRecent().args[4];
    expect(JSON.parse(form).fireSize).toBe('small');
    expect(form).not.toContain('base64');
  });
});
