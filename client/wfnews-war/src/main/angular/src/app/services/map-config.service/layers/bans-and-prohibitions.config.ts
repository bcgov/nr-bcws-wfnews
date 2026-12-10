import { layerSettings } from '.';
import {
  BANS_GEOMETRY_PRECISION,
  BANS_MAX_ALLOWABLE_OFFSET,
} from '@app/utils/ban-municipalities-filter';
import {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
  prohibitionCategorySqlFilter,
} from '@app/utils/prohibition-categories';

export {
  BANS_CAT1_DRAWING_INFO,
  BANS_CAT2_DRAWING_INFO,
  BANS_CAT3_DRAWING_INFO,
};

export function BansAndProhibitionsLayerConfig(ls: layerSettings) {
  return [
    {
      type: 'esri-feature',
      id: 'bans-and-prohibitions-cat1',
      title: 'Fire Prohibitions - Category 1 (Campfires)',
      attribution: 'Copyright © DataBC, Government of British Columbia',
      serviceUrl: ls.bansAndProhibitionsURL,
      where: prohibitionCategorySqlFilter(1),
      drawingInfo: BANS_CAT1_DRAWING_INFO,
      sharedBansCategory: 1,
      maxAllowableOffset: BANS_MAX_ALLOWABLE_OFFSET,
      geometryPrecision: BANS_GEOMETRY_PRECISION,
      opacity: 0.5,
      titleAttribute: 'ACCESS_PROHIBITION_DESCRIPTION',
      geometryAttribute: 'SHAPE',
      popupTemplate:
        `<div class="smk-popup"><div class="popup-header"><mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">block</mat-icon><span class="title-label">Wildfire Prohibitions</span></div><div class="popup-title">{{feature.properties["TYPE"]}}</div><div class="popup-attributes"><div class="label">Date Active:</div><div class="attribute">{{new Date(feature.properties["ACCESS_STATUS_EFFECTIVE_DATE"]).toISOString().slice(0, 10)}}</div></div><div class="popup-attributes"><div class="label">Fire Centre:</div><div class="attribute">{{feature.properties["FIRE_CENTRE_NAME"]}}</div></div><div class="popup-attributes"><div class="label">Fire Prohibitions:</div><div class="attribute attribute-red">{{feature.properties["ACCESS_PROHIBITION_DESCRIPTION"]}}</div></div><div class="popup-button-container"><a v-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Prince George\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansPgUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Cariboo\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCaribooUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Kamloops\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansKamloopsUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Northwest\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansNorthwestUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Southeast\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansSoutheastUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Coastal\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCoastalUrl}">Learn More</a><a v-else class="popup-button" target="_blank" rel="noopener" href="${ls.bansRestrictionsUrl}">Learn More</a></div></div>`,
      attributes: [
        {
          name: 'FIRE_CENTRE_NAME',
          title: 'Fire Centre',
        },
        {
          name: 'ACCESS_STATUS_EFFECTIVE_DATE',
          title: 'Date Active',
        },
        {
          name: 'TYPE',
          title: 'Type',
        },
        {
          name: 'ACCESS_PROHIBITION_DESCRIPTION',
          title: 'Comments',
        },
        {
          name: 'BULLETIN_URL',
          title: 'More Information',
          value: 'See Here',
        },
      ],
      legend: {
        title: ' ',
        url: '/assets/images/category1ban.png',
        width: 20,
        height: 20,
      },
    },
    {
      type: 'esri-feature',
      id: 'bans-and-prohibitions-cat2',
      title: 'Fire Prohibitions - Category 2',
      attribution: 'Copyright © DataBC, Government of British Columbia',
      serviceUrl: ls.bansAndProhibitionsURL,
      where: prohibitionCategorySqlFilter(2),
      drawingInfo: BANS_CAT2_DRAWING_INFO,
      sharedBansCategory: 2,
      maxAllowableOffset: BANS_MAX_ALLOWABLE_OFFSET,
      geometryPrecision: BANS_GEOMETRY_PRECISION,
      opacity: 0.5,
      titleAttribute: 'ACCESS_PROHIBITION_DESCRIPTION',
      geometryAttribute: 'SHAPE',
      popupTemplate:
        `<div class="smk-popup"><div class="popup-header"><mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">block</mat-icon><span class="title-label">Wildfire Prohibitions</span></div><div class="popup-title">{{feature.properties["TYPE"]}}</div><div class="popup-attributes"><div class="label">Date Active:</div><div class="attribute">{{new Date(feature.properties["ACCESS_STATUS_EFFECTIVE_DATE"]).toISOString().slice(0, 10)}}</div></div><div class="popup-attributes"><div class="label">Fire Centre:</div><div class="attribute">{{feature.properties["FIRE_CENTRE_NAME"]}}</div></div><div class="popup-attributes"><div class="label">Fire Prohibitions:</div><div class="attribute attribute-red">{{feature.properties["ACCESS_PROHIBITION_DESCRIPTION"]}}</div></div><div class="popup-button-container"><a v-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Prince George\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansPgUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Cariboo\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCaribooUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Kamloops\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansKamloopsUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Northwest\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansNorthwestUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Southeast\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansSoutheastUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Coastal\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCoastalUrl}">Learn More</a><a v-else class="popup-button" target="_blank" rel="noopener" href="${ls.bansRestrictionsUrl}">Learn More</a></div></div>`,
      attributes: [
        {
          name: 'FIRE_CENTRE_NAME',
          title: 'Fire Centre',
        },
        {
          name: 'ACCESS_STATUS_EFFECTIVE_DATE',
          title: 'Date Active',
        },
        {
          name: 'TYPE',
          title: 'Type',
        },
        {
          name: 'ACCESS_PROHIBITION_DESCRIPTION',
          title: 'Comments',
        },
        {
          name: 'BULLETIN_URL',
          title: 'More Information',
          value: 'See Here',
        },
      ],
      legend: {
        title: ' ',
        url: '/assets/images/category2ban.png',
        width: 20,
        height: 20,
      },
    },
    {
      type: 'esri-feature',
      id: 'bans-and-prohibitions-cat3',
      title: 'Fire Prohibitions - Category 3',
      attribution: 'Copyright © DataBC, Government of British Columbia',
      serviceUrl: ls.bansAndProhibitionsURL,
      where: prohibitionCategorySqlFilter(3),
      drawingInfo: BANS_CAT3_DRAWING_INFO,
      sharedBansCategory: 3,
      maxAllowableOffset: BANS_MAX_ALLOWABLE_OFFSET,
      geometryPrecision: BANS_GEOMETRY_PRECISION,
      opacity: 0.4,
      titleAttribute: 'ACCESS_PROHIBITION_DESCRIPTION',
      geometryAttribute: 'SHAPE',
      popupTemplate:
        `<div class="smk-popup"><div class="popup-header"><mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">block</mat-icon><span class="title-label">Wildfire Prohibitions</span></div><div class="popup-title">{{feature.properties["TYPE"]}}</div><div class="popup-attributes"><div class="label">Date Active:</div><div class="attribute">{{new Date(feature.properties["ACCESS_STATUS_EFFECTIVE_DATE"]).toISOString().slice(0, 10)}}</div></div><div class="popup-attributes"><div class="label">Fire Centre:</div><div class="attribute">{{feature.properties["FIRE_CENTRE_NAME"]}}</div></div><div class="popup-attributes"><div class="label">Fire Prohibitions:</div><div class="attribute attribute-red">{{feature.properties["ACCESS_PROHIBITION_DESCRIPTION"]}}</div></div><div class="popup-button-container"><a v-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Prince George\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansPgUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Cariboo\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCaribooUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Kamloops\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansKamloopsUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Northwest\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansNorthwestUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Southeast\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansSoutheastUrl}">Learn More</a><a v-else-if="feature.properties[\'FIRE_CENTRE_NAME\'] === \'Coastal\'" class="popup-button" target="_blank" rel="noopener" href="${ls.bansCoastalUrl}">Learn More</a><a v-else class="popup-button" target="_blank" rel="noopener" href="${ls.bansRestrictionsUrl}">Learn More</a></div></div>`,
      attributes: [
        {
          name: 'FIRE_CENTRE_NAME',
          title: 'Fire Centre',
        },
        {
          name: 'ACCESS_STATUS_EFFECTIVE_DATE',
          title: 'Date Active',
        },
        {
          name: 'TYPE',
          title: 'Type',
        },
        {
          name: 'ACCESS_PROHIBITION_DESCRIPTION',
          title: 'Comments',
        },
        {
          name: 'BULLETIN_URL',
          title: 'More Information',
          value: 'See Here',
        },
      ],
      legend: {
        title: ' ',
        url: '/assets/images/category3ban.png',
        width: 20,
        height: 20,
      },
    },
  ];
}
