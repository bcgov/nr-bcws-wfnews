import { of } from 'rxjs';
import {
  AppVersionPolicy,
  AppVersionPolicyService,
} from './app-version-policy.service';

describe('AppVersionPolicyService', () => {
  const samplePolicy: AppVersionPolicy = {
    android: { latestBuild: 1099, minimumBuild: 1050 },
    ios: { latestBuild: 413, minimumBuild: 400 },
  };

  let httpClientSpy: any;
  let appConfigSpy: { getConfig: () => any };
  let tokenServiceSpy: { getOauthToken: () => string };
  let service: AppVersionPolicyService;

  beforeEach(() => {
    httpClientSpy = jasmine.createSpyObj('HttpClient', ['get', 'put']);
    appConfigSpy = {
      getConfig: () => ({
        rest: { wfnews: 'https://example.invalid/wfnews-api' },
        application: { wfnewsApiKey: 'test-api-key' },
      }),
    };
    tokenServiceSpy = {
      getOauthToken: () => 'test-oauth-token',
    };
    service = new AppVersionPolicyService(
      appConfigSpy as any,
      tokenServiceSpy as any,
      httpClientSpy,
    );
  });

  it('fetchPublicPolicy calls public endpoint with apikey header only', (done) => {
    httpClientSpy.get.and.returnValue(of(samplePolicy));

    service.fetchPublicPolicy().subscribe((result) => {
      expect(result).toEqual(samplePolicy);
      expect(httpClientSpy.get).toHaveBeenCalledWith(
        'https://example.invalid/wfnews-api/publicAppVersionPolicy',
        {
          headers: {
            apikey: 'test-api-key',
          },
        },
      );
      const options = httpClientSpy.get.calls.mostRecent().args[1];
      expect(options.headers.Authorization).toBeUndefined();
      done();
    });
  });

  it('fetchAdminPolicy calls authenticated endpoint with bearer token and apikey', (done) => {
    httpClientSpy.get.and.returnValue(of(samplePolicy));

    service.fetchAdminPolicy().subscribe((result) => {
      expect(result).toEqual(samplePolicy);
      expect(httpClientSpy.get).toHaveBeenCalledWith(
        'https://example.invalid/wfnews-api/appVersionPolicy',
        {
          headers: {
            Authorization: 'bearer test-oauth-token',
            apikey: 'test-api-key',
          },
        },
      );
      done();
    });
  });

  it('updatePolicy sends PUT to authenticated endpoint with payload and headers', (done) => {
    httpClientSpy.put.and.returnValue(of(samplePolicy));

    service.updatePolicy(samplePolicy).subscribe((result) => {
      expect(result).toEqual(samplePolicy);
      expect(httpClientSpy.put).toHaveBeenCalledWith(
        'https://example.invalid/wfnews-api/appVersionPolicy',
        samplePolicy,
        {
          headers: {
            Authorization: 'bearer test-oauth-token',
            apikey: 'test-api-key',
          },
        },
      );
      done();
    });
  });
});
