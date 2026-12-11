import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { AppUpdateDialogComponent } from '@app/components/common/app-update-dialog/app-update-dialog.component';
import { WfnewsButtonComponent } from '@app/components/common/wfnews-button/wfnews-button.component';
import { NoticeDialogComponent } from './notice-dialog.component';

describe('NoticeDialogComponent', () => {
  let fixture: ComponentFixture<NoticeDialogComponent>;
  let component: NoticeDialogComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [
        NoticeDialogComponent,
        WfnewsButtonComponent,
        AppUpdateDialogComponent,
      ],
      imports: [CommonModule],
      providers: [
        {
          provide: MatDialogRef,
          useValue: jasmine.createSpyObj('MatDialogRef', ['close']),
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(NoticeDialogComponent);
    component = fixture.componentInstance;
    component.title = 'Notice Title';
    fixture.detectChanges();
  });

  it('renders title and accessibility attributes', () => {
    const content: HTMLElement =
      fixture.nativeElement.querySelector('.content');
    const title: HTMLElement = fixture.nativeElement.querySelector('h2.title');

    expect(title.textContent.trim()).toBe('Notice Title');
    expect(content.getAttribute('role')).toBe('dialog');
    expect(content.getAttribute('aria-labelledby')).toBe(title.id);
  });

  it('renders custom role and optional icon', () => {
    component.role = 'alertdialog';
    component.icon = '/assets/images/svg-icons/custom_warning.svg';
    fixture.detectChanges();

    const content: HTMLElement =
      fixture.nativeElement.querySelector('.content');
    const img: HTMLImageElement =
      fixture.nativeElement.querySelector('.icon img');

    expect(content.getAttribute('role')).toBe('alertdialog');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe(
      '/assets/images/svg-icons/custom_warning.svg',
    );
  });

  it('omits icon and button group when not provided', () => {
    expect(fixture.nativeElement.querySelector('.icon')).toBeNull();
    expect(fixture.nativeElement.querySelector('.button-group')).toBeNull();
  });

  it('renders primary and secondary buttons, disables primary, and emits clicks', () => {
    const primarySpy = jasmine.createSpy('primaryClick');
    const secondarySpy = jasmine.createSpy('secondaryClick');
    component.primaryClick.subscribe(primarySpy);
    component.secondaryClick.subscribe(secondarySpy);

    component.primaryLabel = 'Confirm';
    component.primaryIconPath = '/assets/images/svg-icons/phone.svg';
    component.secondaryLabel = 'Cancel';
    fixture.detectChanges();

    const buttons: NodeListOf<HTMLButtonElement> =
      fixture.nativeElement.querySelectorAll('.button-group button');
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent.trim()).toBe('Confirm');
    expect(buttons[1].textContent.trim()).toBe('Cancel');
    expect(buttons[0].disabled).toBe(false);

    buttons[0].click();
    buttons[1].click();
    expect(primarySpy).toHaveBeenCalledTimes(1);
    expect(secondarySpy).toHaveBeenCalledTimes(1);

    component.primaryDisabled = true;
    fixture.detectChanges();
    expect(buttons[0].disabled).toBe(true);
  });

  it('projects body content from composing dialog components', () => {
    const hostFixture = TestBed.createComponent(AppUpdateDialogComponent);
    hostFixture.detectChanges();

    const paragraphs: NodeListOf<HTMLParagraphElement> =
      hostFixture.nativeElement.querySelectorAll('.content p');
    expect(paragraphs.length).toBe(2);
    expect(paragraphs[0].textContent).toContain(
      'A new version of the app is available.',
    );
  });
});
