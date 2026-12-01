import { Component } from '@angular/core';
import { INFORMATION_TEXTS } from '@app/constants';
import { formatFireCentreName } from '@app/utils/identify-results';
import { IdentifyCardBase } from '../identify-card-base';

@Component({
  selector: 'wfnews-identify-ban-municipality-card',
  templateUrl: './identify-ban-municipality-card.component.html',
})
export class IdentifyBanMunicipalityCardComponent extends IdentifyCardBase {
  protected readonly compactOnDesktop = true;
  readonly municipalityBansInfo = INFORMATION_TEXTS.BANS_MUNICIPALITY_INFO;

  get municipalityName(): string {
    return this.p.ADMIN_AREA_NAME || this.item?.title || '';
  }

  get fireCentreName(): string | null {
    return formatFireCentreName(this.p.FIRE_CENTRE_NAME);
  }
}
