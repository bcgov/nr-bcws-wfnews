import { Injectable } from '@angular/core';
import { App } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { AppConfigService } from '@wf1/core-ui';
import { timeout } from 'rxjs/operators';
import {
  AppVersionPolicy,
  AppVersionPolicyService,
} from './app-version-policy.service';

export type AppUpdatePlatform = 'android' | 'ios';
export type AppUpdateStatus = 'none' | 'available' | 'required';
export type AppUpdateCheckResult =
  | { status: 'none' }
  | { status: 'available'; platform: AppUpdatePlatform; latestBuild: number }
  | { status: 'required'; platform: AppUpdatePlatform };

export const UPDATE_CHECK_TIMEOUT_MS = 5000;
export const DISMISSED_APP_UPDATE_BUILD_KEY = 'dismissedAppUpdateBuild';

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return 0;
  }
  const normalized = typeof value === 'string' ? value.trim() : String(value);
  if (!/^\d+$/.test(normalized)) {
    return 0;
  }
  const num = Number(normalized);
  return Number.isSafeInteger(num) && num >= 0 ? num : 0;
}

/**
 * Compares the device build number against the server policy on-device.
 * `0` disables a threshold; `minimumBuild` takes precedence over `latestBuild`.
 */
export function evaluateAppVersionPolicy(
  policy: AppVersionPolicy | null | undefined,
  platform: AppUpdatePlatform,
  currentBuild: number,
  dismissedBuild = 0,
): AppUpdateStatus {
  if (!Number.isSafeInteger(currentBuild) || currentBuild < 0) {
    return 'none';
  }

  const platformPolicy = platform === 'android' ? policy?.android : policy?.ios;
  const latestBuild = toNonNegativeInt(platformPolicy?.latestBuild);
  const minimumBuild = toNonNegativeInt(platformPolicy?.minimumBuild);
  const normalizedDismissed = toNonNegativeInt(dismissedBuild);

  if (minimumBuild > 0 && currentBuild < minimumBuild) {
    return 'required';
  }
  if (
    latestBuild > 0 &&
    currentBuild < latestBuild &&
    latestBuild > normalizedDismissed
  ) {
    return 'available';
  }
  return 'none';
}

// Capacitor plugins are proxies that Jasmine spies cannot wrap directly, so they come through here.
@Injectable({
  providedIn: 'root',
})
export class AppUpdatePlugins {
  isNativePlatform(): boolean {
    return Capacitor.isNativePlatform();
  }

  getPlatform(): string {
    return Capacitor.getPlatform();
  }

  getAppInfo(): Promise<{ build?: string; version?: string }> {
    return App.getInfo();
  }

  openExternalUrl(url: string): Promise<{ completed: boolean }> {
    return AppLauncher.openUrl({ url });
  }

  openInBrowser(url: string): Promise<void> {
    return Browser.open({ url });
  }

  openWindow(url: string): void {
    window.open(url, '_blank');
  }

  async getPreference(key: string): Promise<string | null> {
    const res = await Preferences.get({ key });
    return res?.value ?? null;
  }

  async setPreference(key: string, value: string): Promise<void> {
    await Preferences.set({ key, value });
  }
}

@Injectable({
  providedIn: 'root',
})
export class AppUpdateCheckService {
  constructor(
    private appVersionPolicyService: AppVersionPolicyService,
    private appConfigService: AppConfigService,
    private plugins: AppUpdatePlugins,
  ) {}

  isNativePlatform(): boolean {
    return this.plugins.isNativePlatform();
  }

  async getDismissedBuild(): Promise<number> {
    try {
      const raw = await this.plugins.getPreference(
        DISMISSED_APP_UPDATE_BUILD_KEY,
      );
      return toNonNegativeInt(raw);
    } catch {
      return 0;
    }
  }

  async dismissUpdatePrompt(build: number): Promise<void> {
    const normalized = toNonNegativeInt(build);
    if (normalized <= 0) {
      return;
    }
    try {
      await this.plugins.setPreference(
        DISMISSED_APP_UPDATE_BUILD_KEY,
        String(normalized),
      );
    } catch {
      // Storage errors must never disrupt the user flow.
    }
  }

  async checkForUpdate(): Promise<AppUpdateCheckResult> {
    try {
      if (!this.plugins.isNativePlatform()) {
        return { status: 'none' };
      }

      const platform = this.plugins.getPlatform();
      if (platform !== 'android' && platform !== 'ios') {
        return { status: 'none' };
      }

      const info = await this.plugins.getAppInfo();
      const rawBuild = String(info?.build ?? '').trim();
      if (!/^\d+$/.test(rawBuild)) {
        return { status: 'none' };
      }
      const currentBuild = Number(rawBuild);
      if (!Number.isSafeInteger(currentBuild)) {
        return { status: 'none' };
      }

      const policy = await this.appVersionPolicyService
        .fetchPublicPolicy()
        .pipe(timeout(UPDATE_CHECK_TIMEOUT_MS))
        .toPromise();

      const dismissedBuild = await this.getDismissedBuild();
      const status = evaluateAppVersionPolicy(
        policy,
        platform,
        currentBuild,
        dismissedBuild,
      );
      if (status === 'required') {
        return { status, platform };
      }
      if (status === 'available') {
        const platformPolicy =
          platform === 'android' ? policy?.android : policy?.ios;
        const latestBuild = toNonNegativeInt(platformPolicy?.latestBuild);
        return { status, platform, latestBuild };
      }
      return { status: 'none' };
    } catch {
      // Offline, slow network, or plugin errors must never block startup.
      return { status: 'none' };
    }
  }

  getStoreUrl(platform: AppUpdatePlatform): string | null {
    const externalConfig = this.appConfigService.getConfig()
      ?.externalAppConfig as Record<string, unknown> | undefined;
    const rawUrl =
      platform === 'ios'
        ? externalConfig?.['appStoreUrl']
        : externalConfig?.['googlePlayUrl'];
    if (rawUrl === null || rawUrl === undefined) {
      return null;
    }
    const trimmed = String(rawUrl).trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async openStore(platform: AppUpdatePlatform): Promise<void> {
    const url = this.getStoreUrl(platform);
    if (!url) {
      return;
    }

    try {
      const res = await this.plugins.openExternalUrl(url);
      if (res?.completed !== false) {
        return;
      }
    } catch {
      // Fall through to in-app browser / window.open fallback.
    }

    try {
      await this.plugins.openInBrowser(url);
      return;
    } catch {
      // Fall through to window.open fallback.
    }

    try {
      this.plugins.openWindow(url);
    } catch {
      // Ignore fallback failure.
    }
  }
}
