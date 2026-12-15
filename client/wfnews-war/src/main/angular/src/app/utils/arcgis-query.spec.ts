import { isCutOff, queryAllFeatures } from './arcgis-query';

const LAYER = 'https://agol.test/Bans/FeatureServer/0';
const ok = (body: any) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) }) as any;

describe('queryAllFeatures', () => {
  it('sends one request when the result is not cut off', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.returnValue(ok({ features: [{ id: 1 }] }));

    const data = await queryAllFeatures(`${LAYER}/query?where=1%3D1&f=json`);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(data.features).toEqual([{ id: 1 }]);
  });

  it('pages in object-id order and joins the pages when AGOL cuts the result off', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.callFake((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith('/query')) {
        return ok({ objectIdField: 'FID' });
      }
      const offset = url.searchParams.get('resultOffset');
      if (offset === null) {
        return ok({ features: [{ id: 1 }, { id: 2 }], exceededTransferLimit: true });
      }
      const pages: Record<string, any> = {
        0: { features: [{ id: 1 }, { id: 2 }], exceededTransferLimit: true },
        2: { features: [{ id: 3 }, { id: 4 }], exceededTransferLimit: true },
        4: { features: [{ id: 5 }] },
      };
      return ok(pages[offset]);
    });

    const data = await queryAllFeatures(`${LAYER}/query?where=1%3D1&f=json`);

    expect(data.features.map((f: any) => f.id)).toEqual([1, 2, 3, 4, 5]);
    expect(isCutOff(data)).toBe(false);
    const paged = new URL(String(fetchSpy.calls.argsFor(2)[0]));
    expect(paged.searchParams.get('orderByFields')).toBe('FID');
    expect(paged.searchParams.get('resultRecordCount')).toBe('2');
    expect(paged.searchParams.get('where')).toBe('1=1');
  });

  it('reads the GeoJSON flag in properties', async () => {
    spyOn(window, 'fetch').and.callFake((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith('/query')) {
        return ok({ objectIdField: 'OBJECTID' });
      }
      return url.searchParams.get('resultOffset') === '1'
        ? ok({ type: 'FeatureCollection', features: [{ id: 2 }], properties: {} })
        : ok({ type: 'FeatureCollection', features: [{ id: 1 }], properties: { exceededTransferLimit: true } });
    });

    const data = await queryAllFeatures(`${LAYER}/query?where=1%3D1&f=geojson`);

    expect(data.type).toBe('FeatureCollection');
    expect(data.features.map((f: any) => f.id)).toEqual([1, 2]);
    expect(isCutOff(data)).toBe(false);
  });

  it('rejects an AGOL error answer that comes with HTTP 200', async () => {
    spyOn(window, 'fetch').and.returnValue(ok({ error: { message: 'Invalid query' } }));
    const failed = await queryAllFeatures(`${LAYER}/query?f=json`).then(() => false, () => true);
    expect(failed).toBe(true);
  });
});
