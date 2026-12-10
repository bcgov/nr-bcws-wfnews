import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { ResourcesRoutes } from '@app/utils';
import {
  getBanMunicipalitiesFeatureCollection,
  loadBanMunicipalities,
  prohibitionCategoryPreviewLayer,
  prohibitionMunicipalitiesPreviewLayer,
} from '@app/utils/prohibition-categories';
import { MapConfigService } from '@app/services/map-config.service';
import { AppConfigService } from '@wf1/core-ui';

@Component({
  selector: 'bans-widget',
  templateUrl: './bans-widget.component.html',
  styleUrls: ['./bans-widget.component.scss'],
})
export class BansWidget implements OnInit, AfterViewInit {
  public startupComplete = false;
  public map: any = null;
  mapConfig = null;
  private municipalities: ReturnType<typeof getBanMunicipalitiesFeatureCollection> | null = null;
  bansRestrictionsUrl = this.appConfigService.getConfig().externalAppConfig['bansRestrictionsUrl'].toString();

  constructor(
    private appConfigService: AppConfigService,
    private cdr: ChangeDetectorRef,
    private el: ElementRef,
    private router: Router,
    private mapConfigService: MapConfigService,
  ) {}

  ngOnInit(): void {
    new ResizeObserver(() => {
      this.map?.resize();
    }).observe(this.el.nativeElement);
  }

  ngAfterViewInit(): void {
    const config = this.appConfigService.getConfig();
    const databcUrl = config['mapServices']['openmapsBaseUrl'].toString();
    const agolBansUrl = config['externalAppConfig']['AGOLBansAndProhibitions']
      .toString()
      .replace(/\/+$/, '');

    this.municipalities = getBanMunicipalitiesFeatureCollection(
      databcUrl,
      agolBansUrl,
    );

    this.mapConfigService
      .getPreviewMapConfig({
        maxZoom: 10,
        layers: [
          prohibitionMunicipalitiesPreviewLayer(),
          prohibitionCategoryPreviewLayer(3, agolBansUrl),
          prohibitionCategoryPreviewLayer(2, agolBansUrl),
          prohibitionCategoryPreviewLayer(1, agolBansUrl),
        ],
      })
      .then((cfg) => {
        this.mapConfig = [cfg];
        this.startupComplete = true;
        this.cdr.detectChanges();
      });
  }

  initMap(smk: any) {
    this.map = smk.$viewer.map;
    loadBanMunicipalities(smk, this.municipalities);
    this.cdr.detectChanges();
  }

  toggleMapView(){
    this.router.navigate
    this.router.navigate([ResourcesRoutes.ACTIVEWILDFIREMAP], {
      queryParams: {
        featureType: 'British_Columbia_Bans_and_Prohibition_Areas',
      },
    });
  }
}
