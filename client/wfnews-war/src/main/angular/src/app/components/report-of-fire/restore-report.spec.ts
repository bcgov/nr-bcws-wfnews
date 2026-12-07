import { OfflineReport } from '@app/services/offline-report-queue.service';
import { ReportOfFire } from './reportOfFireModel';
import { formOf, originalIdentity, restoreReport } from './restore-report';

function kept(extra: Partial<OfflineReport> = {}): OfflineReport {
  return {
    submissionID: 'id1',
    queuedTimestamp: 2000,
    syncAttempts: 3,
    resource: JSON.stringify({ submissionID: 'id1', submittedTimestamp: '1000', consentToCall: true, assetsAtRisk: ['homes'] }),
    image1: 'data:image/png;base64,AAAA',
    ...extra,
  };
}

describe('restoreReport', () => {
  it('reads every answer back from the stored form', () => {
    const report = new ReportOfFire();
    report.ifAssetsAtRisk = 'no';
    report.fireSize = 'small';
    report.currentLocation = [49, -123];

    const restored = restoreReport(kept({ form: formOf(report) }));

    expect(restored.ifAssetsAtRisk).toBe('no');
    expect(restored.fireSize).toBe('small');
    expect(restored.currentLocation).toEqual([49, -123]);
  });

  it('falls back to the resource for a report queued before the form was stored', () => {
    const restored = restoreReport(kept());

    expect(restored.consentToCall).toBe('yes');
    expect(restored.ifAssetsAtRisk).toBe('yes');
    expect(restored.assetsAtRisk).toEqual(['homes']);
  });

  it('gives the photos back as data URLs the submit sends as they are', () => {
    const restored = restoreReport(kept());

    expect(restored.image1).toEqual({ webPath: 'data:image/png;base64,AAAA', format: 'png' });
    expect(restored.image2).toBeUndefined();
  });
});

describe('formOf', () => {
  it('leaves the photos out', () => {
    const report = new ReportOfFire();
    report.image1 = { webPath: 'data:image/jpeg;base64,AAAA', format: 'jpeg' };

    expect(formOf(report)).not.toContain('image1');
  });
});

describe('originalIdentity', () => {
  it('keeps the first Submission ID and submitted time', () => {
    expect(originalIdentity(kept())).toEqual({ submissionID: 'id1', submittedTimestamp: '1000' });
  });
});
