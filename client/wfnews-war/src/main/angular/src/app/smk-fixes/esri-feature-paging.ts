// Temporary SMK-defect patch: remove it when SMK pages its esri-feature query.
import { isCutOff, queryAllFeatures } from '@app/utils/arcgis-query';

/** SMK's esri-feature create sends one query, so records past the service limit are lost. */
export function registerEsriFeaturePagingFix(SMK: any): void {
  const MapLibreLayer = SMK?.TYPE?.Layer?.['esri-feature']?.maplibre;
  const originalCreate = MapLibreLayer?.create;
  if (typeof originalCreate !== 'function' || MapLibreLayer._wfnewsPagingPatched) {
    return;
  }
  MapLibreLayer._wfnewsPagingPatched = true;
  MapLibreLayer.create = function (layers: any[], zIndex: any) {
    return Promise.resolve(originalCreate.call(this, layers, zIndex)).then((spec) => {
      const cfg = layers?.[0]?.config;
      if (!isCutOff(spec?.source?.data) || !cfg?.serviceUrl) {
        return spec;
      }
      // The query SMK sends, so only the paging differs.
      const url =
        `${String(cfg.serviceUrl).replace(/\/$/, '')}/query?where=` +
        `${encodeURIComponent(cfg.where || '1=1')}&outFields=*&outSR=4326&f=geojson`;
      return queryAllFeatures(url).then(
        (data) => ({ ...spec, source: { ...spec.source, data } }),
        () => spec,
      );
    });
  };
}
