import { Subject } from 'rxjs';
import { ConfirmationDialogComponent } from '../common/confirmation-dialog/confirmation-dialog.component';
import { ROF_DISCARD_CONFIRM } from './not-delivered-dialog/rof-not-delivered-dialog.component';
import { ReportOfFirePage } from './report-of-fire.component';
import { ReportOfFire } from './reportOfFireModel';

function makeWizard() {
  let closed: Subject<{ confirm: boolean }>;
  const location = { back: jasmine.createSpy('back') };
  const dialog = {
    open: jasmine.createSpy('open').and.callFake(() => {
      closed = new Subject();
      return { afterClosed: () => closed };
    }),
  };
  const service = {
    keptReport: jasmine.createSpy('keptReport'),
    discardNotDelivered: jasmine.createSpy('discardNotDelivered'),
  };
  const wizard = new ReportOfFirePage(
    location as any,
    {} as any,
    { detectChanges: () => undefined } as any,
    {} as any,
    dialog as any,
    { snapshot: { queryParamMap: new Map() } } as any,
    service as any,
  );
  wizard.reportOfFire = new ReportOfFire();
  return { wizard, location, dialog, service, answer: (confirm: boolean) => closed.next({ confirm }) };
}

describe('ReportOfFirePage resend of a kept report', () => {
  for (const pageId of ['review-page', 'call-page']) {
    it(`asks before leaving the ${pageId} discards the report`, () => {
      const { wizard, dialog, service, location, answer } = makeWizard();
      wizard.resendOf = { submissionID: 'a', submittedTimestamp: '1000' };
      wizard.currentPage = { instance: { id: pageId } } as any;

      wizard.exit();

      expect(dialog.open).toHaveBeenCalledWith(ConfirmationDialogComponent, jasmine.objectContaining({ data: ROF_DISCARD_CONFIRM }));
      answer(true);
      expect(service.discardNotDelivered).toHaveBeenCalledWith(['a']);
      expect(location.back).toHaveBeenCalled();
    });
  }

  it('stays on Cancel', () => {
    const { wizard, service, location, answer } = makeWizard();
    wizard.resendOf = { submissionID: 'a', submittedTimestamp: '1000' };
    wizard.currentPage = { instance: { id: 'review-page' } } as any;

    wizard.exit();
    answer(false);

    expect(service.discardNotDelivered).not.toHaveBeenCalled();
    expect(location.back).not.toHaveBeenCalled();
    expect(wizard.resendOf).not.toBeNull();
  });

  it('keeps the usual exit question for a new report', () => {
    const { wizard, dialog } = makeWizard();
    wizard.currentPage = { instance: { id: 'review-page' } } as any;

    wizard.exit();

    expect(dialog.open.calls.mostRecent().args[1].data.title).toBe('Are you sure you want to exit?');
  });

  it('opens the kept report on the Review page with its original ID and time', async () => {
    const { wizard, service } = makeWizard();
    service.keptReport.and.returnValue(Promise.resolve({
      submissionID: 'a',
      queuedTimestamp: 2000,
      syncAttempts: 0,
      resource: JSON.stringify({ submissionID: 'a', submittedTimestamp: '1000' }),
      form: JSON.stringify({ fireSize: 'small' }),
    }));
    spyOn(wizard, 'selectPage').and.callFake(() => (wizard.currentPage = { instance: { mapConfig: null } } as any));

    await wizard.startResend('a');

    expect(wizard.selectPage).toHaveBeenCalledWith('review-page', jasmine.anything());
    expect(wizard.reportOfFire.fireSize).toBe('small');
    expect(wizard.resendOf).toEqual({ submissionID: 'a', submittedTimestamp: '1000' });
  });

  it('opens the call page when the kept report is gone', async () => {
    const { wizard, service } = makeWizard();
    service.keptReport.and.returnValue(Promise.resolve(undefined));
    spyOn(wizard, 'openCallPage');

    await wizard.startResend('a');

    expect(service.discardNotDelivered).toHaveBeenCalledWith(['a']);
    expect(wizard.openCallPage).toHaveBeenCalled();
  });
});
