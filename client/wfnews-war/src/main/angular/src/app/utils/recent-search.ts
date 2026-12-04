export const RECENT_SEARCH_STORAGE_KEY = 'recent-search';
export const MAX_RECENT_SEARCHES = 4;

export interface RecentSearchItem {
  id?: any;
  type?: string;
  title?: string;
  subtitle?: string;
  distance?: string | null;
  relevance?: number;
  location?: number[];
}

const normalizeText = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

const serializeCoords = (value: unknown): string =>
  Array.isArray(value) && value.length > 0
    ? value.map((coord) => String(coord)).join(',')
    : '';

/** Builds a stable deduplication key for a recent search item. */
export function getRecentSearchKey(
  item: RecentSearchItem | null | undefined,
): string {
  const type = normalizeText(item?.type);
  if (!type) {
    return '';
  }

  const title = normalizeText(item?.title);
  const subtitle = normalizeText(item?.subtitle);
  const coords = serializeCoords(item?.location ?? item?.id);

  if (type === 'address') {
    if (title || subtitle) {
      return `${type}:${title}|${subtitle}`;
    }
    return coords ? `${type}:${coords}` : '';
  }

  if (
    item?.id != null &&
    !Array.isArray(item.id) &&
    String(item.id).trim() !== ''
  ) {
    return `${type}:${String(item.id).trim()}`;
  }

  if (title || subtitle) {
    return `${type}:${title}|${subtitle}`;
  }

  return coords ? `${type}:${coords}` : '';
}

/** Keeps the first occurrence of each distinct valid item up to maxItems. */
export function deduplicateRecentSearches<T extends RecentSearchItem>(
  items: T[],
  maxItems = MAX_RECENT_SEARCHES,
): T[] {
  if (!Array.isArray(items)) {
    return [];
  }

  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    if (result.length >= maxItems) {
      break;
    }
    const key = getRecentSearchKey(item);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(item);
  }

  return result;
}

/** Prepends an item, removes any duplicate of it, and caps at maxItems. */
export function addRecentSearch<T extends RecentSearchItem>(
  existing: T[],
  item: T,
  maxItems = MAX_RECENT_SEARCHES,
): T[] {
  return deduplicateRecentSearches(
    [item, ...(Array.isArray(existing) ? existing : [])],
    maxItems,
  );
}

/** Loads recent searches from storage, healing any stored duplicates. */
export function loadRecentSearches<T extends RecentSearchItem>(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): T[] {
  try {
    const raw = storage.getItem(RECENT_SEARCH_STORAGE_KEY);
    if (raw == null) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const deduped = deduplicateRecentSearches<T>(parsed);
    if (deduped.length !== parsed.length) {
      storage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(deduped));
    }
    return deduped;
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** Prepends a selected search result to recent searches in storage without duplicates. */
export function saveRecentSearch<T extends RecentSearchItem>(
  item: T,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): T[] {
  try {
    const raw = storage.getItem(RECENT_SEARCH_STORAGE_KEY);
    let existing: T[] = [];
    if (raw != null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        existing = parsed;
      }
    }
    const updated = addRecentSearch(existing, item);
    storage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch (err) {
    console.error(err);
    return [];
  }
}

/** Removes a recent search item by index from the normalized list and persists it. */
export function removeRecentSearch<T extends RecentSearchItem>(
  index: number,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): T[] {
  try {
    const items = loadRecentSearches<T>(storage);
    if (index >= 0 && index < items.length) {
      items.splice(index, 1);
    }
    storage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(items));
    return items;
  } catch (err) {
    console.error(err);
    return [];
  }
}
