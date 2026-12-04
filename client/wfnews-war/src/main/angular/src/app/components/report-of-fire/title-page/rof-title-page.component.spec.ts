import { RofSubmitResult } from '@app/services/report-of-fire-service';
import ConfigJson from '../report-of-fire.config.json';
import { ReportOfFire } from '../reportOfFireModel';
import { RoFTitlePage } from './rof-title-page.component';

function makePage(pageId: string, submitResult?: RofSubmitResult) {
  const host = { submitResult, openCallPage: jasmine.createSpy('openCallPage') };
  const page = new RoFTitlePage(
    {} as any,
    { detectChanges: () => undefined } as any,
    host as any,
  );
  const data = ConfigJson.pages.find((p) => p.id === pageId);
  page.initialize(data, 0, new ReportOfFire());
  return page;
}

// spyOnProperty is missing from the Jest types that the app build checks specs with.
function browserSaysOffline() {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
}

describe('RoFTitlePage on the Confirmation Page', () => {
  afterEach(() => delete (window.navigator as any).onLine);

  it('shows the received text when the report was sent', () => {
    const page = makePage('final-page', 'sent');

    page.onShown();

    expect(page.offLine).toBe(false);
  });

  it('shows the offline text when the report was queued', () => {
    const page = makePage('final-page', 'queued');

    page.onShown();

    expect(page.offLine).toBe(true);
  });

  it('does not read the browser network flag', () => {
    browserSaysOffline();
    const page = makePage('final-page', 'sent');

    page.onShown();

    expect(page.offLine).toBe(false);
  });

  it('leaves the first page to its own network check', () => {
    browserSaysOffline();
    const page = makePage('first-page', 'sent');

    page.onShown();

    expect(page.offLine).toBe(true);
  });
});
