import {
  buildBanMunicipalitiesCqlFilter,
  clearActiveBanFeaturesCache,
  fetchActiveBanFeatures,
} from './ban-municipalities-filter';

export { clearActiveBanFeaturesCache };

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

export const BANS_MUNICIPALITIES_SLD_PATH =
  'assets/js/smk/bans-and-prohibitions-municipalities.sld';

/**
 * Compacts SLD XML to a single line without inter-tag whitespace, matching
 * SMK's `resolveSLD` so `sld_body` query parameters pass CloudFront WAF.
 */
export function compactSld(sld: string): string {
  return sld.replace(/\s+/g, ' ').replace(/> </g, '><').trim();
}

const ALL_PROHIBITION_CATEGORIES: ProhibitionCategories = {
  isCat1: true,
  isCat2: true,
  isCat3: true,
};

const BANS_MUNICIPALITIES_LAYER_ID = 'bans-and-prohibitions-municipalities';

/**
 * Returns a WMS `cql_filter` restricting municipalities to those near active
 * bans matching `categories`, or `null` when none apply.
 */
export async function getBanMunicipalitiesCqlFilter(
  serviceUrl: string,
  categories: ProhibitionCategories = ALL_PROHIBITION_CATEGORIES,
): Promise<string | null> {
  if (
    !serviceUrl ||
    (!categories.isCat1 && !categories.isCat2 && !categories.isCat3)
  ) {
    return null;
  }
  const bans = await fetchActiveBanFeatures(serviceUrl);
  const geometries = (bans ?? [])
    .filter((ban) => {
      const parsed = parseProhibitionCategories(ban.category);
      return (
        (categories.isCat1 && parsed.isCat1) ||
        (categories.isCat2 && parsed.isCat2) ||
        (categories.isCat3 && parsed.isCat3)
      );
    })
    .map((ban) => ban.geometry);

  return buildBanMunicipalitiesCqlFilter(geometries);
}

/**
 * Builds the non-queryable Municipalities WMS overlay layer for preview maps,
 * filtered to active bans matching `categories` (or returns `null` when none apply).
 */
export async function prohibitionMunicipalitiesPreviewLayer(
  serviceUrl: string,
  sldBody: string,
  categories: ProhibitionCategories = ALL_PROHIBITION_CATEGORIES,
) {
  const where = await getBanMunicipalitiesCqlFilter(serviceUrl, categories);
  if (!where) {
    return null;
  }
  return {
    type: 'wms',
    id: BANS_MUNICIPALITIES_LAYER_ID,
    title: 'Municipalities',
    serviceUrl,
    layerName: 'pub:WHSE_LEGAL_ADMIN_BOUNDARIES.ABMS_MUNICIPALITIES_SP',
    version: '1.1.1',
    sld: compactSld(sldBody),
    where,
    isQueryable: false,
    isVisible: true,
  };
}

/**
 * Keeps `bans-and-prohibitions-municipalities` visibility and `cql_filter`
 * in sync with the active Category 1/2/3 ban layers on the main SMK map.
 */
export function syncBanMunicipalitiesLayer(smk: any): void {
  let syncToken = 0;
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
    const token = ++syncToken;

    const cql =
      categories.isCat1 || categories.isCat2 || categories.isCat3
        ? await getBanMunicipalitiesCqlFilter(layer?.config?.serviceUrl, categories)
        : null;
    if (token !== syncToken) {
      return;
    }

    if (!cql) {
      if (displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)) {
        displayLayers.setItemVisible(BANS_MUNICIPALITIES_LAYER_ID, false);
      }
      return;
    }

    if (layer?.config?.params?.cql_filter !== cql) {
      layer?.setParams?.({ cql_filter: cql });
    }
    if (!displayLayers.isItemVisible(BANS_MUNICIPALITIES_LAYER_ID)) {
      displayLayers.setItemVisible(BANS_MUNICIPALITIES_LAYER_ID, true);
    }
  });
}
