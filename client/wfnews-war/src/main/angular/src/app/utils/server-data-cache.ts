// Same as the CloudFront max_ttl on /services6/* and /maps/*, so the app adds no extra age.
export const SERVER_DATA_MAX_AGE_MS = 5 * 60 * 1000;

export interface ServerDataCacheOptions<T> {
  maxAgeMs?: number;
  /** For data that rarely changes. A restart or a page refresh still loads it again. */
  keepOnResume?: boolean;
  /** The value for a failed load. The failure is not kept, so the next call tries again. */
  onError?: (error: unknown) => T;
}

const caches = new Set<ServerDataCache<any>>();

/** Shares one load per key, expires it, and never keeps a failure. */
export class ServerDataCache<T> {
  readonly keepOnResume: boolean;
  private readonly maxAgeMs: number;
  private readonly entries = new Map<string, { at: number; value: Promise<T> }>();

  constructor(private readonly options: ServerDataCacheOptions<T> = {}) {
    this.keepOnResume = !!options.keepOnResume;
    this.maxAgeMs = options.maxAgeMs ?? SERVER_DATA_MAX_AGE_MS;
    caches.add(this);
  }

  get(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const held = this.entries.get(key);
    if (held && now - held.at <= this.maxAgeMs) {
      return held.value;
    }
    // A key can hold a position, so drop old entries and keep the map small.
    this.entries.forEach((entry, k) => {
      if (now - entry.at > this.maxAgeMs) {
        this.entries.delete(k);
      }
    });

    let loaded: Promise<T>;
    try {
      loaded = load();
    } catch (error) {
      loaded = Promise.reject(error);
    }
    const value: Promise<T> = loaded.catch((error) => {
      if (this.entries.get(key)?.value === value) {
        this.entries.delete(key);
      }
      if (this.options.onError) {
        return this.options.onError(error);
      }
      throw error;
    });
    this.entries.set(key, { at: now, value });
    return value;
  }

  clear(): void {
    this.entries.clear();
  }
}

/** Clears every cache except those kept on resume. The app calls it when it resumes. */
export function clearServerDataCaches(): void {
  caches.forEach((cache) => {
    if (!cache.keepOnResume) {
      cache.clear();
    }
  });
}
