import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ValidationErrors,
} from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  AppVersionPolicy,
  AppVersionPolicyService,
} from '@app/services/app-version-policy.service';

export function nonNegativeIntegerValidator(
  control: AbstractControl,
): ValidationErrors | null {
  const value = control.value;
  if (value === null || value === undefined || value === '') {
    return { nonNegativeInteger: true };
  }
  const normalized = typeof value === 'string' ? value.trim() : String(value);
  if (!/^\d+$/.test(normalized)) {
    return { nonNegativeInteger: true };
  }
  const num = Number(normalized);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { nonNegativeInteger: true };
  }
  return null;
}

export function platformBoundsValidator(
  group: AbstractControl,
): ValidationErrors | null {
  const latestControl = group.get('latestBuild');
  const minControl = group.get('minimumBuild');
  if (!latestControl || !minControl) {
    return null;
  }
  if (latestControl.invalid || minControl.invalid) {
    return null;
  }
  const latest = Number(latestControl.value);
  const minimum = Number(minControl.value);
  if (
    Number.isInteger(latest) &&
    Number.isInteger(minimum) &&
    latest > 0 &&
    minimum > latest
  ) {
    return { minimumExceedsLatest: true };
  }
  return null;
}

@Component({
  selector: 'admin-app-version-panel',
  templateUrl: './app-version-panel.component.html',
  styleUrls: ['./app-version-panel.component.scss'],
})
export class AdminAppVersionPanelComponent implements OnInit {
  public form: FormGroup;
  public loading = false;
  public saving = false;
  public loadFailed = false;
  public savedPolicy: AppVersionPolicy | null = null;

  constructor(
    private fb: FormBuilder,
    private appVersionPolicyService: AppVersionPolicyService,
    private snackbarService: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {
    this.form = this.fb.group({
      android: this.createPlatformGroup(),
      ios: this.createPlatformGroup(),
    });
  }

  private createPlatformGroup(): FormGroup {
    return this.fb.group(
      {
        latestBuild: [0, [nonNegativeIntegerValidator]],
        minimumBuild: [0, [nonNegativeIntegerValidator]],
      },
      { validators: [platformBoundsValidator] },
    );
  }

  ngOnInit(): void {
    this.loadPolicy();
  }

  get androidGroup(): FormGroup {
    return this.form.get('android') as FormGroup;
  }

  get iosGroup(): FormGroup {
    return this.form.get('ios') as FormGroup;
  }

  get hasChanges(): boolean {
    if (!this.savedPolicy) {
      return false;
    }
    const current = this.buildPayload();
    return (
      current.android.latestBuild !== this.savedPolicy.android.latestBuild ||
      current.android.minimumBuild !== this.savedPolicy.android.minimumBuild ||
      current.ios.latestBuild !== this.savedPolicy.ios.latestBuild ||
      current.ios.minimumBuild !== this.savedPolicy.ios.minimumBuild
    );
  }

  public loadPolicy(): void {
    this.loading = true;
    this.loadFailed = false;
    this.cdr.markForCheck();

    this.appVersionPolicyService.fetchAdminPolicy().subscribe({
      next: (policy) => {
        const normalized = this.normalizePolicy(policy);
        this.savedPolicy = normalized;
        this.form.reset(normalized);
        this.form.markAsPristine();
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.loading = false;
        this.loadFailed = true;
        this.snackbarService.open(
          'Failed to load App Version Policy: ' + this.extractErrorMessage(err),
          'OK',
          { duration: 10000, panelClass: 'snackbar-error' },
        );
        this.cdr.markForCheck();
      },
    });
  }

  public async saveChanges(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.hasChanges || this.saving || !this.savedPolicy) {
      this.cdr.markForCheck();
      return;
    }

    const payload = this.buildPayload();
    this.saving = true;
    this.cdr.markForCheck();

    try {
      const updated = await this.appVersionPolicyService
        .updatePolicy(payload)
        .toPromise();
      const normalized = this.normalizePolicy(updated);
      this.savedPolicy = normalized;
      this.form.reset(normalized);
      this.form.markAsPristine();
      this.snackbarService.open(
        'App Version Policy saved successfully',
        'OK',
        { duration: 10000, panelClass: 'snackbar-success-v2' },
      );
    } catch (err) {
      this.snackbarService.open(
        'Failed to save App Version Policy: ' + this.extractErrorMessage(err),
        'OK',
        { duration: 10000, panelClass: 'snackbar-error' },
      );
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  private normalizePolicy(policy?: AppVersionPolicy | null): AppVersionPolicy {
    return {
      android: {
        latestBuild: Number(policy?.android?.latestBuild ?? 0),
        minimumBuild: Number(policy?.android?.minimumBuild ?? 0),
      },
      ios: {
        latestBuild: Number(policy?.ios?.latestBuild ?? 0),
        minimumBuild: Number(policy?.ios?.minimumBuild ?? 0),
      },
    };
  }

  private buildPayload(): AppVersionPolicy {
    const raw = this.form.getRawValue();
    return {
      android: {
        latestBuild: Number(raw.android.latestBuild),
        minimumBuild: Number(raw.android.minimumBuild),
      },
      ios: {
        latestBuild: Number(raw.ios.latestBuild),
        minimumBuild: Number(raw.ios.minimumBuild),
      },
    };
  }

  private extractErrorMessage(err: any): string {
    const serverMessages = err?.error?.messages;
    if (Array.isArray(serverMessages) && serverMessages.length > 0) {
      return serverMessages.map((m: any) => m?.message || m).join('; ');
    }
    return err?.message || err?.statusText || JSON.stringify(err);
  }
}
