import { registerEsriFeaturePagingFix } from './esri-feature-paging';

const ok = (body: any) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) }) as any;

describe('registerEsriFeaturePagingFix', () => {
  function smkWith(data: any) {
    const create = jasmine
      .createSpy('create')
      .and.returnValue(Promise.resolve({ sourceId: 's', source: { type: 'geojson', data }, layers: [{ id: 'fill' }] }));
    const smk: any = { TYPE: { Layer: { 'esri-feature': { maplibre: { create } } } } };
    registerEsriFeaturePagingFix(smk);
    return { smk, create };
  }
  const layers = [{ config: { id: 'evac', serviceUrl: 'https://agol.test/Evac/FeatureServer/0', where: "STATUS <> 'All Clear'" } }];

  it('keeps SMK spec as it is when the result is complete', async () => {
    const fetchSpy = spyOn(window, 'fetch');
    const { smk, create } = smkWith({ type: 'FeatureCollection', features: [{ id: 1 }] });

    const spec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call({}, layers, 3);

    expect(create).toHaveBeenCalledWith(layers, 3);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spec.source.data.features).toEqual([{ id: 1 }]);
  });

  it('fetches every page with the same query when SMK result is cut off', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.callFake((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith('/query')) {
        return ok({ objectIdField: 'OBJECTID' });
      }
      const offset = url.searchParams.get('resultOffset');
      if (offset === '1') {
        return ok({ type: 'FeatureCollection', features: [{ id: 2 }] });
      }
      return ok({ type: 'FeatureCollection', features: [{ id: 1 }], properties: { exceededTransferLimit: true } });
    });
    const { smk } = smkWith({ type: 'FeatureCollection', features: [{ id: 1 }], properties: { exceededTransferLimit: true } });

    const spec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call({}, layers, 3);

    expect(spec.source.data.features.map((f: any) => f.id)).toEqual([1, 2]);
    expect(spec.layers).toEqual([{ id: 'fill' }]);
    const query = new URL(String(fetchSpy.calls.argsFor(0)[0]));
    expect(query.searchParams.get('where')).toBe("STATUS <> 'All Clear'");
    expect(query.searchParams.get('f')).toBe('geojson');
  });

  it('keeps the first page when paging fails', async () => {
    spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('offline')));
    const { smk } = smkWith({ type: 'FeatureCollection', features: [{ id: 1 }], properties: { exceededTransferLimit: true } });

    const spec = await smk.TYPE.Layer['esri-feature'].maplibre.create.call({}, layers, 3);

    expect(spec.source.data.features).toEqual([{ id: 1 }]);
  });
});
