import {
  BANS_GEOMETRY_PRECISION,
  BANS_MAX_ALLOWABLE_OFFSET,
  clearBanMunicipalitiesCache as clearBanMunicipalitiesFilterCache,
  fetchActiveBanFeatures,
  fetchMunicipalityFeatures,
  MunicipalityFeature,
  selectBanMunicipalities,
} from './ban-municipalities-filter';

const filteredMunicipalitiesCache = new Map<
  string,
  Promise<{ type: 'FeatureCollection'; features: MunicipalityFeature[] } | null>
>();

export function clearBanMunicipalitiesCache(): void {
  filteredMunicipalitiesCache.clear();
  clearBanMunicipalitiesFilterCache();
}

export interface ProhibitionCategories {
  isCat1: boolean;
  isCat2: boolean;
  isCat3: boolean;
}

/**
 * Parses comma-separated category numbers from the Bans and Prohibitions
 * CATEGORY field (e.g. "Category 1,2,3"). Any numbers other than 1, 2, 3
 * are ignored.
 */
export function parseProhibitionCategories(
  category?: string | null,
): ProhibitionCategories {
  if (!category) {
    return { isCat1: false, isCat2: false, isCat3: false };
  }
  const tokens = new Set(
    category
      .replace(/category/gi, '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part === '1' || part === '2' || part === '3'),
  );
  return {
    isCat1: tokens.has('1'),
    isCat2: tokens.has('2'),
    isCat3: tokens.has('3'),
  };
}

/**
 * Builds an AGOL standardized SQL WHERE filter matching a single prohibition
 * category number (1, 2, or 3) inside the CATEGORY field (e.g. "Category 1,2,3")
 * while ignoring other numbers (e.g. 4, 5, 10, 12, 13).
 */
export function prohibitionCategorySqlFilter(category: 1 | 2 | 3): string {
  return [
    `CATEGORY = '${category}'`,
    `CATEGORY LIKE '${category},%'`,
    `CATEGORY LIKE '${category} %'`,
    `CATEGORY LIKE '% ${category}'`,
    `CATEGORY LIKE '% ${category},%'`,
    `CATEGORY LIKE '% ${category} %'`,
    `CATEGORY LIKE '%,${category}'`,
    `CATEGORY LIKE '%,${category},%'`,
    `CATEGORY LIKE '%,${category} %'`,
    `UPPER(CATEGORY) LIKE '%Y${category}'`,
    `UPPER(CATEGORY) LIKE '%Y${category},%'`,
    `UPPER(CATEGORY) LIKE '%Y${category} %'`,
  ].join(' OR ');
}

export const BANS_CAT1_DRAWING_INFO = {
  renderer: {
    type: 'simple',
    symbol: {
      type: 'esriSFS',
      style: 'esriSFSBackwardDiagonal',
      color: [183, 83, 1, 255],
      hatchSize: 16,
      hatchWidth: 2,
      outline: {
        type: 'esriSLS',
        style: 'esriSLSSolid',
        color: [0, 0, 0, 255],
        width: 2,
      },
    },
  },
};

export const BANS_CAT2_DRAWING_INFO = {
  renderer: {
    type: 'simple',
    symbol: {
      type: 'esriSFS',
      style: 'esriSFSForwardDiagonal',
      color: [183, 83, 1, 255],
      hatchSize: 16,
      hatchWidth: 2,
      outline: {
        type: 'esriSLS',
        style: 'esriSLSSolid',
        color: [0, 0, 0, 255],
        width: 2,
      },
    },
  },
};

export const BANS_CAT3_DRAWING_INFO = {
  renderer: {
    type: 'simple',
    symbol: {
      type: 'esriSFS',
      style: 'esriSFSSolid',
      color: [255, 255, 86, 153],
      outline: {
        type: 'esriSLS',
        style: 'esriSLSSolid',
        color: [0, 0, 0, 255],
        width: 3,
      },
    },
  },
};

const BANS_DRAWING_INFO_BY_CATEGORY = {
  1: BANS_CAT1_DRAWING_INFO,
  2: BANS_CAT2_DRAWING_INFO,
  3: BANS_CAT3_DRAWING_INFO,
};

/**
 * Builds an AGOL `esri-feature` preview layer for a single prohibition category.
 */
export function prohibitionCategoryPreviewLayer(
  category: 1 | 2 | 3,
  agolBansUrl: string,
) {
  return {
    type: 'esri-feature',
    id: `bans-cat${category}`,
    title: `bans-cat${category}`,
    serviceUrl: agolBansUrl.replace(/\/+$/, ''),
    where: prohibitionCategorySqlFilter(category),
    drawingInfo: BANS_DRAWING_INFO_BY_CATEGORY[category],
    sharedBansCategory: category,
    maxAllowableOffset: BANS_MAX_ALLOWABLE_OFFSET,
    geometryPrecision: BANS_GEOMETRY_PRECISION,
    opacity: 0.5,
    isVisible: true,
  };
}

export const BANS_MUNICIPALITIES_VECTOR_STYLE = {
  fillColor: '#CDAA66',
  fillOpacity: 0.6,
  strokeColor: '#888888',
  strokeWidth: 1,
  strokeOpacity: 1,
};

const ALL_PROHIBITION_CATEGORIES: ProhibitionCategories = {
  isCat1: true,
  isCat2: true,
  isCat3: true,
};

const BANS_MUNICIPALITIES_LAYER_ID = 'bans-and-prohibitions-municipalities';

/**
 * Returns a GeoJSON FeatureCollection of municipalities near active bans
 * matching `categories`, or `null` when none apply.
 */
export function getBanMunicipalitiesFeatureCollection(
  openmapsBaseUrl: string,
  agolBansUrl: string,
  categories: ProhibitionCategories = ALL_PROHIBITION_CATEGORIES,
): Promise<{ type: 'FeatureCollection'; features: MunicipalityFeature[] } | null> {
  if (
    !openmapsBaseUrl ||
    !agolBansUrl ||
    (!categories.isCat1 && !categories.isCat2 && !categories.isCat3)
  ) {
    return Promise.resolve(null);
  }

  const cacheKey = `${openmapsBaseUrl}|${agolBansUrl}|${Boolean(categories.isCat1)}:${Boolean(categories.isCat2)}:${Boolean(categories.isCat3)}`;
  const cached = filteredMunicipalitiesCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const promise = Promise.all([
    fetchActiveBanFeatures(agolBansUrl),
    fetchMunicipalityFeatures(openmapsBaseUrl),
  ])
    .then(([bans, municipalities]) => {
      if (!bans || !municipalities) {
        filteredMunicipalitiesCache.delete(cacheKey);
        return null;
      }
      if (!bans.length || !municipalities.length) {
        return null;
      }

      const geometries = bans
        .filter((ban) => {
          const parsed = parseProhibitionCategories(ban.category);
          return (
            (categories.isCat1 && parsed.isCat1) ||
            (categories.isCat2 && parsed.isCat2) ||
            (categories.isCat3 && parsed.isCat3)
          );
        })
        .map((ban) => ban.geometry);
      if (!geometries.length) {
        return null;
      }

      const features = selectBanMunicipalities(municipalities, geometries);
      return features.length ? { type: 'FeatureCollection' as const, features } : null;
    })
    .catch(() => {
      filteredMunicipalitiesCache.delete(cacheKey);
      return null;
    });

  filteredMunicipalitiesCache.set(cacheKey, promise);
  return promise;
}

/**
 * Builds an empty, non-queryable Municipalities vector overlay layer for preview maps
 * so the map initializes without waiting for WFS data.
 */
export function prohibitionMunicipalitiesPreviewLayer() {
  return {
    type: 'vector',
    id: BANS_MUNICIPALITIES_LAYER_ID,
    title: 'Municipalities',
    data: { type: 'FeatureCollection', features: [] },
    style: BANS_MUNICIPALITIES_VECTOR_STYLE,
    isQueryable: false,
    isVisible: true,
  };
}

/**
 * Loads an asynchronously resolved municipalities FeatureCollection into the
 * preview map's SMK vector layer once ready.
 */
export function loadBanMunicipalities(
  smk: any,
  fc:
    | Promise<{ type: 'FeatureCollection'; features: MunicipalityFeature[] } | null>
    | null
    | undefined,
): void {
  if (!fc) {
    return;
  }
  fc.then((data) => {
    if (data) {
      smk?.$viewer?.layerId?.[BANS_MUNICIPALITIES_LAYER_ID]?.load?.(data);
    }
  }).catch(() => undefined);
}

/**
 * Keeps `bans-and-prohibitions-municipalities` vector data and visibility
 * in sync with the active Category 1/2/3 ban layers on the main SMK map.
 */
export function syncBanMunicipalitiesLayer(smk: any): void {
  let syncToken = 0;
  let lastLoadedKey: string | null = null;
  let scheduled = false;

  smk?.$viewer?.changedLayerVisibility?.(() => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    Promise.resolve().then(async () => {
      scheduled = false;
      const displayLayers = smk?.$viewer?.displayContext?.layers;
      if (!displayLayers) {
        return;
      }

      const categories: ProhibitionCategories = {
        isCat1: Boolean(displayLayers.isItemVisible('bans-and-prohibitions-cat1')),
        isCat2: Boolean(displayLayers.isItemVisible('bans-and-prohibitions-cat2')),
        isCat3: Boolean(displayLayers.isItemVisible('bans-and-prohibitions-cat3')),
      };
      const layer = smk?.$viewer?.layerId?.[BANS_MUNICIPALITIES_LAYER_ID];

      if (!categories.isCat1 && !categories.isCat2 && !categories.isCat3) {
        ++syncToken;
        if (lastLoadedKey !== null) {
          lastLoadedKey = null;
          layer?.clear?.();
        }
        if (displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)) {
          displayLayers.setItemVisible(BANS_MUNICIPALITIES_LAYER_ID, false);
        }
        return;
      }

      const categoryKey = `${categories.isCat1}:${categories.isCat2}:${categories.isCat3}`;
      if (
        lastLoadedKey === categoryKey &&
        displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)
      ) {
        delete smk?.$viewer?.deadViewerLayer?.[BANS_MUNICIPALITIES_LAYER_ID];
        return;
      }

      const openmapsUrl = layer?.config?.serviceUrl;
      const agolBansUrl =
        smk?.$viewer?.layerId?.['bans-and-prohibitions-cat1']?.config?.serviceUrl ||
        smk?.$viewer?.layerId?.['bans-and-prohibitions-cat2']?.config?.serviceUrl ||
        smk?.$viewer?.layerId?.['bans-and-prohibitions-cat3']?.config?.serviceUrl;
      const token = ++syncToken;
      const fc = await getBanMunicipalitiesFeatureCollection(
        openmapsUrl,
        agolBansUrl,
        categories,
      );
      if (token !== syncToken) {
        return;
      }

      if (!fc) {
        lastLoadedKey = null;
        layer?.clear?.();
        if (displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)) {
          displayLayers.setItemVisible(BANS_MUNICIPALITIES_LAYER_ID, false);
        }
        return;
      }

      if (lastLoadedKey !== categoryKey) {
        layer?.load?.(fc);
        lastLoadedKey = categoryKey;
      }
      // SMK's updateLayersVisible() adds invisible layers to deadViewerLayer and does not
      // clear them if they turn visible before finishedLoading fires.
      delete smk?.$viewer?.deadViewerLayer?.[BANS_MUNICIPALITIES_LAYER_ID];
      if (!displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)) {
        displayLayers.setItemVisible(BANS_MUNICIPALITIES_LAYER_ID, true);
      }
    });
  });
}
