import { FormBuilder } from '@angular/forms';
import { AppVersionPolicy } from '@app/services/app-version-policy.service';
import { of, throwError } from 'rxjs';
import { AdminAppVersionPanelComponent } from './app-version-panel.component';

describe('AdminAppVersionPanelComponent', () => {
  const initialPolicy: AppVersionPolicy = {
    android: { latestBuild: 1099, minimumBuild: 0 },
    ios: { latestBuild: 413, minimumBuild: 400 },
  };

  let policyServiceSpy: any;
  let snackbarSpy: any;
  let cdrSpy: any;
  let component: AdminAppVersionPanelComponent;

  beforeEach(() => {
    policyServiceSpy = jasmine.createSpyObj('AppVersionPolicyService', [
      'fetchAdminPolicy',
      'updatePolicy',
    ]);
    policyServiceSpy.fetchAdminPolicy.and.returnValue(of(initialPolicy));

    snackbarSpy = jasmine.createSpyObj('MatSnackBar', ['open']);
    cdrSpy = jasmine.createSpyObj('ChangeDetectorRef', ['markForCheck']);

    component = new AdminAppVersionPanelComponent(
      new FormBuilder(),
      policyServiceSpy,
      snackbarSpy,
      cdrSpy,
    );
  });

  it('loads initial policy on init and clears dirty state', () => {
    component.ngOnInit();

    expect(component.loading).toBe(false);
    expect(component.loadFailed).toBe(false);
    expect(component.androidGroup.value).toEqual({
      latestBuild: 1099,
      minimumBuild: 0,
    });
    expect(component.iosGroup.value).toEqual({
      latestBuild: 413,
      minimumBuild: 400,
    });
    expect(component.hasChanges).toBe(false);
  });

  it('validates build numbers and bounds', () => {
    component.ngOnInit();

    component.androidGroup.patchValue({ latestBuild: -1, minimumBuild: 0 });
    expect(component.androidGroup.get('latestBuild')?.hasError('nonNegativeInteger')).toBe(true);
    expect(component.form.invalid).toBe(true);

    component.androidGroup.patchValue({ latestBuild: 12.5, minimumBuild: 0 });
    expect(component.androidGroup.get('latestBuild')?.hasError('nonNegativeInteger')).toBe(true);

    component.androidGroup.patchValue({ latestBuild: '', minimumBuild: 0 });
    expect(component.androidGroup.get('latestBuild')?.hasError('nonNegativeInteger')).toBe(true);

    component.androidGroup.patchValue({ latestBuild: 'abc', minimumBuild: 0 });
    expect(component.androidGroup.get('latestBuild')?.hasError('nonNegativeInteger')).toBe(true);

    component.androidGroup.patchValue({ latestBuild: '1e2', minimumBuild: 0 });
    expect(component.androidGroup.get('latestBuild')?.hasError('nonNegativeInteger')).toBe(true);

    component.androidGroup.patchValue({ latestBuild: 100, minimumBuild: 200 });
    expect(component.androidGroup.hasError('minimumExceedsLatest')).toBe(true);
    expect(component.form.invalid).toBe(true);

    // 0 disables latestBuild prompt while minimumBuild remains valid
    component.androidGroup.patchValue({ latestBuild: 0, minimumBuild: 200 });
    expect(component.androidGroup.hasError('minimumExceedsLatest')).toBe(false);
    expect(component.form.valid).toBe(true);
  });

  it('does not save when unchanged or form is invalid', async () => {
    component.ngOnInit();
    await component.saveChanges();
    expect(policyServiceSpy.updatePolicy).not.toHaveBeenCalled();

    component.androidGroup.patchValue({ latestBuild: 100, minimumBuild: 200 });
    expect(component.form.invalid).toBe(true);
    await component.saveChanges();
    expect(policyServiceSpy.updatePolicy).not.toHaveBeenCalled();
  });

  it('saves changes directly and shows success snackbar', async () => {
    component.ngOnInit();
    component.androidGroup.patchValue({ latestBuild: 1100, minimumBuild: 1050 });
    const updatedPolicy: AppVersionPolicy = {
      android: { latestBuild: 1100, minimumBuild: 1050 },
      ios: { latestBuild: 413, minimumBuild: 400 },
    };

    policyServiceSpy.updatePolicy.and.returnValue(of(updatedPolicy));

    await component.saveChanges();

    expect(policyServiceSpy.updatePolicy).toHaveBeenCalledWith(updatedPolicy);
    expect(component.hasChanges).toBe(false);
    expect(component.saving).toBe(false);
    expect(snackbarSpy.open).toHaveBeenCalledWith(
      'App Version Policy saved successfully',
      'OK',
      jasmine.objectContaining({ panelClass: 'snackbar-success-v2' }),
    );
  });

  it('shows error snackbar when load or save fails', async () => {
    policyServiceSpy.fetchAdminPolicy.and.returnValue(
      throwError({ message: 'Network down' }),
    );
    component.ngOnInit();

    expect(component.loadFailed).toBe(true);
    expect(snackbarSpy.open).toHaveBeenCalledWith(
      jasmine.stringMatching(/Failed to load App Version Policy/),
      'OK',
      jasmine.objectContaining({ panelClass: 'snackbar-error' }),
    );

    snackbarSpy.open.calls.reset();
    policyServiceSpy.fetchAdminPolicy.and.returnValue(of(initialPolicy));
    component.ngOnInit();
    component.iosGroup.patchValue({ latestBuild: 414 });

    policyServiceSpy.updatePolicy.and.returnValue(
      throwError({ error: { messages: [{ message: 'Invalid build' }] } }),
    );

    await component.saveChanges();

    expect(component.saving).toBe(false);
    expect(snackbarSpy.open).toHaveBeenCalledWith(
      jasmine.stringMatching(/Invalid build/),
      'OK',
      jasmine.objectContaining({ panelClass: 'snackbar-error' }),
    );
  });
});
