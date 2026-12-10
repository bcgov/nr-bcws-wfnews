import {
  clearBanMunicipalitiesCache,
  fetchActiveBanFeatures,
  fetchMunicipalityFeatures,
  MunicipalityFeature,
  selectBanMunicipalities,
} from './ban-municipalities-filter';

export { clearBanMunicipalitiesCache };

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
 * Builds a GeoServer CQL filter matching a single prohibition category number
 * (1, 2, or 3) inside the comma-separated CATEGORY field (e.g. "Category 1,2,3")
 * while ignoring any other numbers (e.g. 4, 5, 12).
 */
export function prohibitionCategoryCqlFilter(category: 1 | 2 | 3): string {
  return `strMatches(CATEGORY, '.*(^|[^0-9])${category}([^0-9]|$).*') = true`;
}

/**
 * Compacts SLD XML to a single line without inter-tag whitespace, matching
 * SMK's `resolveSLD` so `sld_body` query parameters pass CloudFront WAF.
 */
export function compactSld(sld: string): string {
  return sld.replace(/\s+/g, ' ').replace(/> </g, '><').trim();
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
export async function getBanMunicipalitiesFeatureCollection(
  serviceUrl: string,
  categories: ProhibitionCategories = ALL_PROHIBITION_CATEGORIES,
): Promise<{ type: 'FeatureCollection'; features: MunicipalityFeature[] } | null> {
  if (
    !serviceUrl ||
    (!categories.isCat1 && !categories.isCat2 && !categories.isCat3)
  ) {
    return null;
  }

  const [bans, municipalities] = await Promise.all([
    fetchActiveBanFeatures(serviceUrl),
    fetchMunicipalityFeatures(serviceUrl),
  ]);
  if (!bans?.length || !municipalities?.length) {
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
  return features.length ? { type: 'FeatureCollection', features } : null;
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

  smk?.$viewer?.changedLayerVisibility?.(async () => {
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

    const serviceUrl =
      layer?.config?.serviceUrl ||
      smk?.$viewer?.layerId?.['bans-and-prohibitions-cat1']?.config?.serviceUrl;
    const token = ++syncToken;
    const fc = await getBanMunicipalitiesFeatureCollection(serviceUrl, categories);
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
}
