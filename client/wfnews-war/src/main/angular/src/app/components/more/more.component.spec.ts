import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { DebugAccessService } from '@app/services/debug-access.service';
import { AppConfigService } from '@wf1/core-ui';
import { MoreComponent } from './more.component';

describe('MoreComponent', () => {
  let fixture: ComponentFixture<MoreComponent>;
  let windowOpenSpy: jasmine.Spy;

  const mockUrls = {
    bcwsDisclaimerUrl: 'https://example.test/disclaimer',
    privacyUrl: 'https://example.test/privacy',
    copyrightUrl: 'https://example.test/copyright',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [MoreComponent],
      providers: [
        {
          provide: Router,
          useValue: {
            url: '/more',
            navigate: jasmine.createSpy('navigate'),
          },
        },
        {
          provide: AppConfigService,
          useValue: {
            getConfig: () => ({
              application: {
                version: '2.7.0',
                baseUrl: 'http://localhost/',
              },
              externalAppConfig: mockUrls,
            }),
          },
        },
        {
          provide: DebugAccessService,
          useValue: {
            tap: jasmine.createSpy('tap').and.returnValue(9),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MoreComponent);
    fixture.detectChanges();
    windowOpenSpy = spyOn(window, 'open');
  });

  const getBottomItem = (label: string): HTMLElement => {
    const items = Array.from(
      fixture.nativeElement.querySelectorAll('.bottom-section-item') as NodeListOf<HTMLElement>,
    );
    const match = items.find((el) => el.textContent?.trim() === label);
    expect(match).toBeTruthy();
    return match;
  };

  it('opens the Disclaimer, Privacy, and Copyright URLs via Angular click bindings', () => {
    const cases: Array<[string, string]> = [
      ['Disclaimer', mockUrls.bcwsDisclaimerUrl],
      ['Privacy', mockUrls.privacyUrl],
      ['Copyright', mockUrls.copyrightUrl],
    ];

    for (const [label, expectedUrl] of cases) {
      const element = getBottomItem(label);
      expect(element.getAttribute('onclick')).toBeNull();
      element.click();
      expect(windowOpenSpy).toHaveBeenCalledWith(expectedUrl, '_blank');
    }
  });
});
