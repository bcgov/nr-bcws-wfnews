import { AppConfigService } from '@wf1/core-ui';
import { MapServices, MapServiceStatus } from '..';
import { AbmsMunicipalitiesLayerConfig } from './abms-municipalities.config';
import { AbmsRegionalDistrictsLayerConfig } from './abms-regional-districts.config';
import { ActiveWildfiresLayerConfig } from './active-wildfires.config';
import { ActiveWildfiresHeatmapLayerConfig } from './active-wildfires.heatmap.config';
import { AreaRestrictionsLayerConfig } from './area-restrictions.config';
import { BansAndProhibitionsLayerConfig } from './bans-and-prohibitions.config';
import { FireCentresLayerConfig } from './bc-fire-centres.config';
import { ProtectedLandsAccessRestrictionsLayerConfig } from './bc-parks-closures.config';
import { WildfiresInactiveLayerConfig } from './bcws-activefires-publicview-inactive.config';
import { CLABIndianReservesLayerConfig } from './clab-indian-reserves.config';
import { ClosedRecreationSitesLayerConfig } from './closed-recreation-sites.config';
import { DangerRatingLayerConfig } from './danger-rating.config';
import { DriveBCEventsLayerConfig } from './drive-bc-active-events.config';
import { EvacuationOrdersLayerConfig } from './evacuation-orders-and-alerts-wms.config';
import { FirePerimetersLayerConfig } from './fire-perimeters.config';
import { FntTreatyLandLayerConfig } from './fnt-treaty-land.config';
import { SmokeForecastLayerConfig } from './eccc-pm25-smoke-forecast.config';
import { PrecipitationLayerConfig } from './precipitation.config';
import { WeatherStationsLayerConfig } from './weather-stations.config';
import { WeatherLayerConfig } from './weather.config';
//import { FuelTreatmentLayerConfig } from './fuel-treatment';
//import { PrescribedFireLayerConfig } from './prescribed-fire.config';

export interface layerSettings {
  openmapsBaseUrl: string;
  services6BaseUrl: string;
  drivebcBaseUrl: string;
  wfnewsUrl: string;
  evacOrdersURL: string;
  areaRestrictionsURL: string;
  bansAndProhibitionsURL: string;
  bansPgUrl: string;
  bansCaribooUrl: string;
  bansKamloopsUrl: string;
  bansNorthwestUrl: string;
  bansSoutheastUrl: string;
  bansCoastalUrl: string;
  bansRestrictionsUrl: string;
}
export function LayerConfig(
  mapServices: MapServices,
  serviceStatus: MapServiceStatus,
  appConfigService: AppConfigService,
) {
  const ls: layerSettings = {
    openmapsBaseUrl: mapServices['openmapsBaseUrl'],
    drivebcBaseUrl: mapServices['drivebcBaseUrl'],
    services6BaseUrl: mapServices['services6BaseUrl'],
    wfnewsUrl: mapServices['wfnews'],
    evacOrdersURL: appConfigService.getConfig().externalAppConfig['AGOLevacOrders'].toString(),
    areaRestrictionsURL: appConfigService.getConfig().externalAppConfig['AGOLareaRestrictions'].toString().replace(/\/+$/, ''),
    bansAndProhibitionsURL: appConfigService.getConfig().externalAppConfig['AGOLBansAndProhibitions'].toString().replace(/\/+$/, ''),
    bansPgUrl: appConfigService.getConfig().externalAppConfig['bansPgUrl'].toString(),
    bansCaribooUrl: appConfigService.getConfig().externalAppConfig['bansCaribooUrl'].toString(),
    bansKamloopsUrl: appConfigService.getConfig().externalAppConfig['bansKamloopsUrl'].toString(),
    bansNorthwestUrl: appConfigService.getConfig().externalAppConfig['bansNorthwestUrl'].toString(),
    bansSoutheastUrl: appConfigService.getConfig().externalAppConfig['bansSoutheastUrl'].toString(),
    bansCoastalUrl: appConfigService.getConfig().externalAppConfig['bansCoastalUrl'].toString(),
    bansRestrictionsUrl: appConfigService.getConfig().externalAppConfig['bansRestrictionsUrl'].toString(),
  };

  return [
    ...ActiveWildfiresLayerConfig(
      ls,
      appConfigService.getConfig().application['wfnewsApiKey'],
    ),
    ...AreaRestrictionsLayerConfig(ls),
    ...BansAndProhibitionsLayerConfig(ls),
    ...FireCentresLayerConfig(ls),
    ...WildfiresInactiveLayerConfig(ls),
    ...ClosedRecreationSitesLayerConfig(ls),
    ...DangerRatingLayerConfig(ls),
    ...DriveBCEventsLayerConfig(ls),
    ...EvacuationOrdersLayerConfig(ls),
    ...FirePerimetersLayerConfig(ls),
    ...SmokeForecastLayerConfig(ls),
    // ...PrescribedFireLayerConfig( ls ),
    ...WeatherLayerConfig(ls),
    ...WeatherStationsLayerConfig(ls),
    ...PrecipitationLayerConfig(ls),
    ...ActiveWildfiresHeatmapLayerConfig(ls),
    ...CLABIndianReservesLayerConfig(ls),
    ...FntTreatyLandLayerConfig(ls),
    ...AbmsMunicipalitiesLayerConfig(ls),
    ...AbmsRegionalDistrictsLayerConfig(ls),
    ...ProtectedLandsAccessRestrictionsLayerConfig(ls),
    // ...FuelTreatmentLayerConfig(ls),
  ];
}
