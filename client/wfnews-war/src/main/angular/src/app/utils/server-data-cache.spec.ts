import {
  clearServerDataCaches,
  SERVER_DATA_MAX_AGE_MS,
  ServerDataCache,
} from './server-data-cache';

describe('ServerDataCache', () => {
  const start = new Date(2026, 6, 1, 12, 0, 0);
  const at = (ms: number) => jasmine.clock().mockDate(new Date(start.getTime() + ms));

  beforeEach(() => {
    jasmine.clock().install();
    at(0);
  });

  afterEach(() => jasmine.clock().uninstall());

  it('shares one load per key until the max age has passed', async () => {
    const cache = new ServerDataCache<number>();
    let loads = 0;
    const load = () => Promise.resolve(++loads);

    const first = cache.get('a', load);
    expect(cache.get('a', load)).toBe(first);
    expect(await cache.get('b', load)).toBe(2);

    at(SERVER_DATA_MAX_AGE_MS);
    expect(await cache.get('a', load)).toBe(1);

    at(SERVER_DATA_MAX_AGE_MS + 1);
    expect(await cache.get('a', load)).toBe(3);
  });

  it('uses its own max age', async () => {
    const cache = new ServerDataCache<number>({ maxAgeMs: 1000 });
    let loads = 0;
    const load = () => Promise.resolve(++loads);

    await cache.get('a', load);
    at(1001);
    expect(await cache.get('a', load)).toBe(2);
  });

  it('does not keep a failure, and gives the onError value', async () => {
    const cache = new ServerDataCache<string | null>({ onError: () => null });
    const load = jasmine
      .createSpy('load')
      .and.returnValues(Promise.reject(new Error('offline')), Promise.resolve('data'));

    expect(await cache.get('a', load)).toBeNull();
    expect(await cache.get('a', load)).toBe('data');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('rejects a failure when there is no onError, also when load throws', async () => {
    const cache = new ServerDataCache<string>();

    const rejected = (p: Promise<unknown>) => p.then(() => false, () => true);

    expect(await rejected(cache.get('a', () => Promise.reject(new Error('offline'))))).toBe(true);
    expect(
      await rejected(
        cache.get('a', () => {
          throw new Error('bad url');
        }),
      ),
    ).toBe(true);
    expect(await cache.get('a', () => Promise.resolve('data'))).toBe('data');
  });

  it('clearServerDataCaches clears every cache that is not kept on resume', async () => {
    const changing = new ServerDataCache<number>();
    const kept = new ServerDataCache<number>({ maxAgeMs: Infinity, keepOnResume: true });
    let loads = 0;
    const load = () => Promise.resolve(++loads);

    await changing.get('a', load);
    await kept.get('a', load);
    clearServerDataCaches();

    expect(await changing.get('a', load)).toBe(3);
    expect(await kept.get('a', load)).toBe(2);
  });
});
