import {
  RECENT_SEARCH_STORAGE_KEY,
  RecentSearchItem,
  addRecentSearch,
  loadRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from './recent-search';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key) : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    dump: () => store.get(RECENT_SEARCH_STORAGE_KEY),
  };
}

const address = (
  title: string,
  subtitle: string,
  coords: [number, number] = [-123.36, 48.42],
  overrides: Partial<RecentSearchItem> = {},
): RecentSearchItem => ({
  id: [...coords],
  type: 'address',
  title,
  subtitle,
  distance: null,
  relevance: 1,
  location: [...coords],
  ...overrides,
});

const incident = (
  id: string,
  title = id,
  overrides: Partial<RecentSearchItem> = {},
): RecentSearchItem => ({
  id,
  type: 'incident',
  title,
  subtitle: 'Coastal Fire Centre',
  distance: '12',
  relevance: 1,
  location: [-122, 50],
  ...overrides,
});

describe('recent-search', () => {
  describe('addRecentSearch', () => {
    it('prepends distinct items and caps at 4 by evicting the oldest', () => {
      let list: RecentSearchItem[] = [];
      list = addRecentSearch(list, incident('K10001'));
      list = addRecentSearch(list, incident('K10002'));
      list = addRecentSearch(list, incident('K10003'));
      list = addRecentSearch(list, incident('K10004'));
      list = addRecentSearch(list, incident('K10005'));

      expect(list.map((i) => i.id)).toEqual([
        'K10005',
        'K10004',
        'K10003',
        'K10002',
      ]);
    });

    it('moves a re-added incident with the same id to index 0 without duplicating or evicting the 4th item', () => {
      const existing = [
        incident('K10004'),
        incident('K10003', 'Old Fire (K10003)', { distance: '10', relevance: 4 }),
        incident('K10002'),
        incident('K10001'),
      ];
      const updated = addRecentSearch(
        existing,
        incident('K10003', 'Updated Fire (K10003)', { distance: '25', relevance: 1 }),
      );

      expect(updated.length).toBe(4);
      expect(updated.map((i) => i.id)).toEqual([
        'K10003',
        'K10004',
        'K10002',
        'K10001',
      ]);
      expect(updated[0].distance).toBe('25');
    });

    it('deduplicates addresses by normalized title and subtitle across fresh coordinate arrays and varying distance/relevance', () => {
      const existing = [
        incident('K10001'),
        address('123 Main St', 'Victoria', [-123.36, 48.42], {
          distance: '5',
          relevance: 4,
        }),
      ];
      const reselected = address('  123 main st ', 'VICTORIA', [-123.36, 48.42], {
        distance: '8',
        relevance: 1,
      });

      const updated = addRecentSearch(existing, reselected);

      expect(updated.length).toBe(2);
      expect(updated[0].type).toBe('address');
      expect(updated[0].distance).toBe('8');
      expect(updated[1].id).toBe('K10001');
    });

    it('keeps distinct addresses separate', () => {
      const a1 = address('123 Main St', 'Victoria', [-123.36, 48.42]);
      const a2 = address('123 Main St', 'Vancouver', [-123.12, 49.28]);
      const a3 = address('456 Oak St', 'Victoria', [-123.35, 48.43]);

      let list = addRecentSearch([], a1);
      list = addRecentSearch(list, a2);
      list = addRecentSearch(list, a3);

      expect(list.length).toBe(3);
      expect(list.map((i) => `${i.title}|${i.subtitle}`)).toEqual([
        '456 Oak St|Victoria',
        '123 Main St|Vancouver',
        '123 Main St|Victoria',
      ]);
    });

    it('handles evacuation order and alert IDs including id 0 while keeping order and alert distinct', () => {
      const orderZero: RecentSearchItem = {
        id: 0,
        type: 'order',
        title: 'Evac Event A',
        subtitle: '',
        distance: null,
        relevance: 1,
        location: [-120, 50],
      };
      const alertZero: RecentSearchItem = {
        id: 0,
        type: 'alert',
        title: 'Evac Event B',
        subtitle: '',
        distance: null,
        relevance: 2,
        location: [-121, 51],
      };
      const orderZeroAgain: RecentSearchItem = {
        id: 0,
        type: 'order',
        title: 'Evac Event A',
        subtitle: '',
        distance: '3',
        relevance: 2,
        location: [-120, 50],
      };

      let list = addRecentSearch([], orderZero);
      list = addRecentSearch(list, alertZero);
      list = addRecentSearch(list, orderZeroAgain);

      expect(list.length).toBe(2);
      expect(list.map((i) => `${i.type}:${i.id}`)).toEqual([
        'order:0',
        'alert:0',
      ]);
    });
  });

  describe('loadRecentSearches', () => {
    it('deduplicates already-persisted duplicates, drops invalid items, caps at 4, and heals storage', () => {
      const raw = [
        { title: 'Missing type' },
        incident('K10001'),
        incident('K10001', 'Duplicate K10001'),
        address('100 Gorge Rd', 'Victoria'),
        incident('K10002'),
        address('100 gorge rd', 'victoria'),
        incident('K10003'),
        incident('K10004'),
      ];
      const storage = createMemoryStorage({
        [RECENT_SEARCH_STORAGE_KEY]: JSON.stringify(raw),
      });

      const loaded = loadRecentSearches(storage);

      expect(loaded.length).toBe(4);
      expect(loaded.map((i) => i.title)).toEqual([
        'K10001',
        '100 Gorge Rd',
        'K10002',
        'K10003',
      ]);
      expect(JSON.parse(storage.dump())).toEqual(loaded);
    });

    it('returns an empty array when storage is empty or contains malformed JSON', () => {
      expect(loadRecentSearches(createMemoryStorage())).toEqual([]);

      spyOn(console, 'error');
      const malformed = createMemoryStorage({
        [RECENT_SEARCH_STORAGE_KEY]: '{not-valid-json',
      });
      expect(loadRecentSearches(malformed)).toEqual([]);
    });
  });

  describe('saveRecentSearch and removeRecentSearch', () => {
    it('saves deduplicated items and removes by index against the normalized list', () => {
      const storage = createMemoryStorage({
        [RECENT_SEARCH_STORAGE_KEY]: JSON.stringify([
          incident('K10001'),
          incident('K10001'),
          incident('K10002'),
        ]),
      });

      const saved = saveRecentSearch(incident('K10003'), storage);
      expect(saved.map((i) => i.id)).toEqual(['K10003', 'K10001', 'K10002']);

      const afterRemove = removeRecentSearch(1, storage);
      expect(afterRemove.map((i) => i.id)).toEqual(['K10003', 'K10002']);
      expect(
        JSON.parse(storage.dump()).map((i: RecentSearchItem) => i.id),
      ).toEqual(['K10003', 'K10002']);
    });
  });
});
