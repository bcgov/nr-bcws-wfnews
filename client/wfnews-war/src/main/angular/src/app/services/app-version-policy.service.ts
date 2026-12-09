import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { AppConfigService, TokenService } from '@wf1/core-ui';
import { Observable } from 'rxjs';

export interface PlatformVersionPolicy {
  latestBuild: number;
  minimumBuild: number;
}

export interface AppVersionPolicy {
  android: PlatformVersionPolicy;
  ios: PlatformVersionPolicy;
}

@Injectable({
  providedIn: 'root',
})
export class AppVersionPolicyService {
  constructor(
    private appConfigService: AppConfigService,
    private tokenService: TokenService,
    private httpClient: HttpClient,
  ) {}

  private get wfnewsBaseUrl(): string {
    return this.appConfigService.getConfig().rest['wfnews'];
  }

  private getPublicHeaders(): { headers: { apikey: string } } {
    return {
      headers: {
        apikey: this.appConfigService.getConfig().application['wfnewsApiKey'],
      },
    };
  }

  private getAdminHeaders(): {
    headers: { Authorization: string; apikey: string };
  } {
    return {
      headers: {
        Authorization: `bearer ${this.tokenService.getOauthToken()}`,
        apikey: this.appConfigService.getConfig().application['wfnewsApiKey'],
      },
    };
  }

  public fetchPublicPolicy(): Observable<AppVersionPolicy> {
    const url = `${this.wfnewsBaseUrl}/publicAppVersionPolicy`;
    return this.httpClient.get<AppVersionPolicy>(url, this.getPublicHeaders());
  }

  public fetchAdminPolicy(): Observable<AppVersionPolicy> {
    const url = `${this.wfnewsBaseUrl}/appVersionPolicy`;
    return this.httpClient.get<AppVersionPolicy>(url, this.getAdminHeaders());
  }

  public updatePolicy(policy: AppVersionPolicy): Observable<AppVersionPolicy> {
    const url = `${this.wfnewsBaseUrl}/appVersionPolicy`;
    return this.httpClient.put<AppVersionPolicy>(
      url,
      policy,
      this.getAdminHeaders(),
    );
  }
}
