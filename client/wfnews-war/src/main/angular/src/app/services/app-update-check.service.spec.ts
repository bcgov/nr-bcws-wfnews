import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { AppVersionPolicy } from '@app/services/app-version-policy.service';
import { NEVER, of, throwError } from 'rxjs';
import {
  AppUpdateCheckService,
  DISMISSED_APP_UPDATE_BUILD_KEY,
  UPDATE_CHECK_TIMEOUT_MS,
  evaluateAppVersionPolicy,
} from './app-update-check.service';

describe('AppUpdateCheckService', () => {
  const samplePolicy: AppVersionPolicy = {
    android: { latestBuild: 1100, minimumBuild: 1050 },
    ios: { latestBuild: 420, minimumBuild: 410 },
  };

  let policyServiceSpy: any;
  let appConfigSpy: { getConfig: () => any };
  let pluginsSpy: any;
  let service: AppUpdateCheckService;

  beforeEach(() => {
    policyServiceSpy = jasmine.createSpyObj('AppVersionPolicyService', [
      'fetchPublicPolicy',
    ]);
    policyServiceSpy.fetchPublicPolicy.and.returnValue(of(samplePolicy));

    appConfigSpy = {
      getConfig: () => ({
        externalAppConfig: {
          appStoreUrl: 'https://apps.apple.com/ca/app/bc-wildfire-service/id1477675008',
          googlePlayUrl: 'https://play.google.com/store/apps/details?id=ca.bc.gov.WildfireInformation',
        },
      }),
    };

    pluginsSpy = jasmine.createSpyObj('AppUpdatePlugins', [
      'isNativePlatform',
      'getPlatform',
      'getAppInfo',
      'openExternalUrl',
      'openInBrowser',
      'openWindow',
      'getPreference',
      'setPreference',
    ]);
    pluginsSpy.isNativePlatform.and.returnValue(true);
    pluginsSpy.getPlatform.and.returnValue('android');
    pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '1099', version: '2.7.0' }));
    pluginsSpy.openExternalUrl.and.returnValue(Promise.resolve({ completed: true }));
    pluginsSpy.openInBrowser.and.returnValue(Promise.resolve());
    pluginsSpy.getPreference.and.returnValue(Promise.resolve(null));
    pluginsSpy.setPreference.and.returnValue(Promise.resolve());

    service = new AppUpdateCheckService(
      policyServiceSpy,
      appConfigSpy as any,
      pluginsSpy,
    );
  });

  describe('evaluateAppVersionPolicy', () => {
    it('returns none when thresholds are disabled (0) or currentBuild meets latest', () => {
      const disabled: AppVersionPolicy = {
        android: { latestBuild: 0, minimumBuild: 0 },
        ios: { latestBuild: 0, minimumBuild: 0 },
      };
      expect(evaluateAppVersionPolicy(disabled, 'android', 100)).toBe('none');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1100)).toBe('none');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1200)).toBe('none');
    });

    it('prioritizes required over available and supports minimumBuild with latestBuild = 0', () => {
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1049)).toBe('required');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1050)).toBe('available');
      expect(evaluateAppVersionPolicy(samplePolicy, 'ios', 409)).toBe('required');
      expect(evaluateAppVersionPolicy(samplePolicy, 'ios', 415)).toBe('available');

      const minOnly: AppVersionPolicy = {
        android: { latestBuild: 0, minimumBuild: 1050 },
        ios: { latestBuild: 0, minimumBuild: 0 },
      };
      expect(evaluateAppVersionPolicy(minOnly, 'android', 1049)).toBe('required');
      expect(evaluateAppVersionPolicy(minOnly, 'android', 1050)).toBe('none');
      expect(evaluateAppVersionPolicy(minOnly, 'ios', 100)).toBe('none');
    });

    it('suppresses available prompt until latestBuild exceeds dismissedBuild while still enforcing required', () => {
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1099, 1100)).toBe('none');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1099, 1150)).toBe('none');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1099, 1099)).toBe('available');
      expect(evaluateAppVersionPolicy(samplePolicy, 'android', 1049, 1100)).toBe('required');
    });
  });

  describe('checkForUpdate', () => {
    it('returns none on web without calling getAppInfo or policy API', async () => {
      pluginsSpy.isNativePlatform.and.returnValue(false);

      const res = await service.checkForUpdate();

      expect(res).toEqual({ status: 'none' });
      expect(pluginsSpy.getAppInfo).not.toHaveBeenCalled();
      expect(policyServiceSpy.fetchPublicPolicy).not.toHaveBeenCalled();
    });

    it('returns none when build string is invalid without calling policy API', async () => {
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: 'abc' }));

      const res = await service.checkForUpdate();

      expect(res).toEqual({ status: 'none' });
      expect(policyServiceSpy.fetchPublicPolicy).not.toHaveBeenCalled();
    });

    it('returns none silently when policy fetch errors', async () => {
      policyServiceSpy.fetchPublicPolicy.and.returnValue(
        throwError({ status: 503, message: 'Offline' }),
      );

      const res = await service.checkForUpdate();

      expect(res).toEqual({ status: 'none' });
    });

    it('returns none silently when policy fetch exceeds timeout', fakeAsync(() => {
      policyServiceSpy.fetchPublicPolicy.and.returnValue(NEVER);

      let result: any;
      service.checkForUpdate().then((res) => {
        result = res;
      });

      flushMicrotasks();
      tick(UPDATE_CHECK_TIMEOUT_MS + 1);
      flushMicrotasks();

      expect(result).toEqual({ status: 'none' });
    }));

    it('returns available or required with detected native platform', async () => {
      pluginsSpy.getPlatform.and.returnValue('android');
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '1099' }));
      expect(await service.checkForUpdate()).toEqual({
        status: 'available',
        platform: 'android',
        latestBuild: 1100,
      });

      pluginsSpy.getPlatform.and.returnValue('ios');
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '405' }));
      expect(await service.checkForUpdate()).toEqual({
        status: 'required',
        platform: 'ios',
      });
    });

    it('skips optional prompt when latestBuild was dismissed and re-prompts on newer latestBuild', async () => {
      pluginsSpy.getPreference.and.returnValue(Promise.resolve('1100'));
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '1099' }));

      expect(await service.checkForUpdate()).toEqual({ status: 'none' });
      expect(pluginsSpy.getPreference).toHaveBeenCalledWith(
        DISMISSED_APP_UPDATE_BUILD_KEY,
      );

      policyServiceSpy.fetchPublicPolicy.and.returnValue(
        of({
          android: { latestBuild: 1101, minimumBuild: 1050 },
          ios: { latestBuild: 420, minimumBuild: 410 },
        }),
      );
      expect(await service.checkForUpdate()).toEqual({
        status: 'available',
        platform: 'android',
        latestBuild: 1101,
      });
    });

    it('still returns required when minimumBuild is not met even if latestBuild was dismissed', async () => {
      pluginsSpy.getPreference.and.returnValue(Promise.resolve('1100'));
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '1049' }));

      expect(await service.checkForUpdate()).toEqual({
        status: 'required',
        platform: 'android',
      });
    });

    it('falls back to dismissedBuild = 0 when reading preferences fails', async () => {
      pluginsSpy.getPreference.and.returnValue(
        Promise.reject(new Error('Preferences unavailable')),
      );
      pluginsSpy.getAppInfo.and.returnValue(Promise.resolve({ build: '1099' }));

      expect(await service.checkForUpdate()).toEqual({
        status: 'available',
        platform: 'android',
        latestBuild: 1100,
      });
    });
  });

  describe('dismissUpdatePrompt', () => {
    it('stores positive dismissed build and ignores invalid values or storage failures', async () => {
      await service.dismissUpdatePrompt(1100);
      expect(pluginsSpy.setPreference).toHaveBeenCalledWith(
        DISMISSED_APP_UPDATE_BUILD_KEY,
        '1100',
      );

      pluginsSpy.setPreference.calls.reset();
      await service.dismissUpdatePrompt(0);
      await service.dismissUpdatePrompt(-5);
      await service.dismissUpdatePrompt(NaN);
      expect(pluginsSpy.setPreference).not.toHaveBeenCalled();

      pluginsSpy.setPreference.and.returnValue(
        Promise.reject(new Error('Write failed')),
      );
      await service.dismissUpdatePrompt(1105);
      expect(pluginsSpy.setPreference).toHaveBeenCalledWith(
        DISMISSED_APP_UPDATE_BUILD_KEY,
        '1105',
      );
    });
  });

  describe('openStore', () => {
    it('uses AppLauncher with the platform store URL first', async () => {
      await service.openStore('android');
      expect(pluginsSpy.openExternalUrl).toHaveBeenCalledWith(
        'https://play.google.com/store/apps/details?id=ca.bc.gov.WildfireInformation',
      );
      expect(pluginsSpy.openInBrowser).not.toHaveBeenCalled();

      pluginsSpy.openExternalUrl.calls.reset();
      await service.openStore('ios');
      expect(pluginsSpy.openExternalUrl).toHaveBeenCalledWith(
        'https://apps.apple.com/ca/app/bc-wildfire-service/id1477675008',
      );
    });

    it('falls back to Browser.open and window.open when AppLauncher fails', async () => {
      pluginsSpy.openExternalUrl.and.returnValue(Promise.resolve({ completed: false }));
      await service.openStore('android');
      expect(pluginsSpy.openInBrowser).toHaveBeenCalledWith(
        'https://play.google.com/store/apps/details?id=ca.bc.gov.WildfireInformation',
      );
      expect(pluginsSpy.openWindow).not.toHaveBeenCalled();

      pluginsSpy.openInBrowser.calls.reset();
      pluginsSpy.openExternalUrl.and.returnValue(Promise.reject(new Error('No launcher')));
      pluginsSpy.openInBrowser.and.returnValue(Promise.reject(new Error('No browser')));

      await service.openStore('ios');
      expect(pluginsSpy.openWindow).toHaveBeenCalledWith(
        'https://apps.apple.com/ca/app/bc-wildfire-service/id1477675008',
      );
    });
  });
});
