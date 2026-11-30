import { fakeAsync, tick } from '@angular/core/testing';
import { NEVER, of, Subject, throwError } from 'rxjs';
import {
  ConnectivityService,
  MAP_PING_TIMEOUT_MS,
} from './connectivity.service';

function makeService(getImpl: () => any): ConnectivityService {
  const http = { get: jasmine.createSpy('get').and.callFake(getImpl) };
  const appConfig = {
    getConfig: () => ({ rest: { wfnews: 'https://example.invalid/wfnews-api' } }),
  };
  return new ConnectivityService(http as any, appConfig as any);
}

describe('ConnectivityService', () => {
  it('answers true when the ping succeeds', async () => {
    const service = makeService(() => of({ ok: true }));

    expect(await service.checkOnlineStatus()).toBe(true);
  });

  it('answers false when the ping fails', async () => {
    const service = makeService(() => throwError(new Error('offline')));

    expect(await service.checkOnlineStatus()).toBe(false);
  });

  it('answers false when a weak-network ping stalls past the given timeout', fakeAsync(() => {
    const service = makeService(() => NEVER);
    let online: boolean | undefined;

    service.checkOnlineStatus(MAP_PING_TIMEOUT_MS).then((result) => {
      online = result;
    });

    tick(MAP_PING_TIMEOUT_MS - 1);
    expect(online).toBeUndefined();

    tick(1);
    expect(online).toBe(false);
  }));

  it('does not time out when no timeout is passed', fakeAsync(() => {
    const response$ = new Subject<any>();
    const service = makeService(() => response$.asObservable());
    let online: boolean | undefined;

    service.checkOnlineStatus().then((result) => {
      online = result;
    });

    tick(MAP_PING_TIMEOUT_MS * 10);
    expect(online).toBeUndefined();

    response$.next({ ok: true });
    response$.complete();
    tick();
    expect(online).toBe(true);
  }));
});
