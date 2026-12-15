// Stops a service that keeps saying there is more.
const MAX_PAGES = 50;

/** True when AGOL stopped at its record limit (f=json or f=geojson). */
export function isCutOff(data: any): boolean {
  return !!(data?.exceededTransferLimit || data?.properties?.exceededTransferLimit);
}

async function getJson(url: string): Promise<any> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`AGOL query failed: ${resp.status}`);
  }
  const data = await resp.json();
  if (data?.error) {
    throw new Error(data.error.message || 'AGOL query error');
  }
  return data;
}

async function objectIdField(layerUrl: string): Promise<string> {
  try {
    return (await getJson(`${layerUrl}?f=json`)).objectIdField || 'OBJECTID';
  } catch {
    return 'OBJECTID';
  }
}

/**
 * Sends the query once, as before. Only when AGOL cuts the result off does it fetch every
 * page again in object-id order and join them.
 */
export async function queryAllFeatures(queryUrl: string): Promise<any> {
  const first = await getJson(queryUrl);
  const pageSize = (first.features || []).length;
  if (!isCutOff(first) || !pageSize) {
    return first;
  }

  const url = new URL(queryUrl);
  url.searchParams.set('orderByFields', await objectIdField(queryUrl.split('/query')[0]));
  url.searchParams.set('resultRecordCount', String(pageSize));
  const features: any[] = [];
  let last = first;
  for (let page = 0; page < MAX_PAGES; page++) {
    url.searchParams.set('resultOffset', String(page * pageSize));
    last = await getJson(url.toString());
    const pageFeatures = last.features || [];
    features.push(...pageFeatures);
    if (!isCutOff(last) || !pageFeatures.length) {
      break;
    }
  }
  if (isCutOff(last)) {
    console.warn(`AGOL query still cut off after ${MAX_PAGES} pages: ${queryUrl}`);
  }
  const joined = { ...last, features };
  delete joined.exceededTransferLimit;
  if (joined.properties) {
    joined.properties = { ...joined.properties };
    delete joined.properties.exceededTransferLimit;
  }
  return joined;
}
