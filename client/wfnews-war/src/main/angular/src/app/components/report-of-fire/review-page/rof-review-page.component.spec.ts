import { RofSubmitResult } from '@app/services/report-of-fire-service';
import { ReportOfFire } from '../reportOfFireModel';
import { RoFReviewPage } from './rof-review-page.component';

function makePage(save: () => Promise<RofSubmitResult>) {
  const host = {
    submitResult: undefined as RofSubmitResult,
    openCallPage: jasmine.createSpy('openCallPage'),
  };
  const service = {
    saveReportOfFire: jasmine.createSpy('saveReportOfFire').and.callFake(save),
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
