import { Location } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer, Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import {
  CapacitorService,
  LocationNotification,
} from '@app/services/capacitor-service';
import { App, URLOpenListenerEvent } from '@capacitor/app';
import { AppConfigService, TokenService } from '@wf1/core-ui';
import {
  RouterLink,
  WfApplicationConfiguration,
  WfApplicationState,
} from '@wf1/wfcc-application-ui';
import { WfMenuItems } from '@wf1/wfcc-application-ui/application/components/wf-menu/wf-menu.component';
import * as moment from 'moment';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import {
  AppUpdateDialogComponent,
  AppUpdateDialogResult,
} from './components/common/app-update-dialog/app-update-dialog.component';
import { noticeDialogConfig } from './components/common/notice-dialog/notice-dialog.component';
import { DisclaimerDialogComponent } from './components/disclaimer-dialog/disclaimer-dialog.component';
import {
  AppUpdateCheckService,
  AppUpdatePlatform,
} from './services/app-update-check.service';
import { ApplicationStateService } from './services/application-state.service';
import { RofSyncService } from './services/rof-sync.service';
import { UpdateService } from './services/update.service';
import { WFMapService } from './services/wf-map.service';
import {
  ResourcesRoutes,
  isMobileView,
  isMobileView as mobileView,
  snowPlowHelper,
} from './utils';

export const ICON = {
  ADVISORIES: 'advisories',
  BOOKMARK: 'bookmark',
  CLOUD_SUN: 'cloud-sun',
  CONTACT_US: 'contact-us',
  DOT: 'dot',
  EXCLAMATION_CIRCLE: 'exclamation-circle',
  EXT_LINK: 'external-link',
  FACEBOOK_SQUARE: 'fb-square',
  FACEBOOK: 'facebook',
  FILTER_CANCEL: 'filter-cancel',
  FIRE: 'fire',
  INCIDENT: 'incident',
  MAP_SIGNS: 'map-signs',
  MAP: 'map',
  MAP_HOVER: 'map-hover',
  CAMPING: 'camping',
  LARGER: 'larger',
  CAMERA: 'camera',
  IMAGE: 'image',
  CAMERA_GREY: 'camera-grey',
  IMAGE_GREY: 'image-grey',
  EDIT: 'edit',
  LOCATION_OFF: 'location-off',
  DASHBOARD: 'dashboard',
  MORE: 'more',
  REPORT: 'report',
  SAVED: 'saved',
  ARROW: 'arrow',
  CANCEL: 'cancel',
  AREA_RESTRICTION: 'area-restriction',
  BAN: 'ban',
  FIRE_DANGER_VERY_LOW: 'fire-danger-very-low',
  FIRE_DANGER_LOW: 'fire-danger-low',
  FIRE_DANGER_MODERATE: 'fire-danger-moderate',
  FIRE_DANGER_HIGH: 'fire-danger-high',
  FIRE_DANGER_EXTREME: 'fire-danger-extreme',
  ROAD_EVENT: 'road-event',
  CLOSED_RECREATION_SITE: 'closed-recreation-site',
  REGIONAL_DISTRICTS: 'regional-districts',
  BROWN_SQUARE: 'brown-square',
  INDIAN_RESERVE: 'indian-reserve',
  LOCATION_DISABLED: 'location-disabled',
  LOCATION_ENABLED: 'location-enabled',
  CALENDAR: 'calendar',
  ZOOM_IN: 'zoom-in',
  AGENCY: 'agency',
  CARBON_GAUGE: 'carbon-gauge',
  ARROW_LEFT: 'arrow-left',
  ARROW_RIGHT: 'arrow-right',
  CARBON_LAYER: 'carbon-layer',
  PHONE_SQUARE: 'phone-square',
  EXT_LINK_SQUARE: 'external-link-square',
};

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent implements OnDestroy, OnInit, AfterViewInit {
  title = 'News';

  isLoggedIn = true;
  hasAccess = true;

  applicationConfig: WfApplicationConfiguration = {
    title: 'Wildfire News',
    device: this.applicationStateService.getDevice(),
    userName: '',
    version: {
      long: '',
      short: '',
    },
    environment: '',
  };

  applicationState: WfApplicationState = {
    menu: 'hidden',
  };

  appMenu: WfMenuItems;
  footerMenu: WfMenuItems;
  orientation;

  lastSuccessPollSub: Subscription;
  lastSyncDate;
  lastSyncValue = undefined;
  tokenSubscription: Subscription;
  activeMenuItem = '';

  public url;
  public snowPlowHelper = snowPlowHelper;
  public isMobileView = mobileView;
  public updateRequired = false;
  private updatePlatform: AppUpdatePlatform | null = null;
  private disclaimerClosed: Promise<void> = Promise.resolve();

  constructor(
    protected appConfigService: AppConfigService,
    protected router: Router,
    protected location: Location,
    protected updateService: UpdateService,
    protected applicationStateService: ApplicationStateService,
    protected matIconRegistry: MatIconRegistry,
    protected domSanitizer: DomSanitizer,
    protected tokenService: TokenService,
    protected cdr: ChangeDetectorRef,
    protected dialog: MatDialog,
    protected wfMapService: WFMapService,
    protected capacitorService: CapacitorService,
    protected zone: NgZone,
    protected titleService: Title,
    protected metaService: Meta,
    protected rofSyncService: RofSyncService,
    protected appUpdateCheckService: AppUpdateCheckService,
  ) {
  }

  @HostListener('window:orientationchange', ['$event'])
  onOrientationChange() {
    this.onSizeChange();
  }

  @HostListener('window:resize', ['$event'])
  onResize() {
    this.onSizeChange();
  }

  ngOnInit() {
    if (this.isMobileView()) {
      this.initializeDeepLinks();
      if (typeof (window.screen.orientation as any).lock === 'function') {
        const lock = (window.screen.orientation as any).lock('portrait');
        (lock as Promise<any>)
          .then(() => {
            console.log('Orientation locked to Portrait');
          })
          .catch((err) => {
            console.error('Failed to lock device orientation: ', err);
          });
      } else {
        console.error('Failed to lock device orientation');
      }
    }

    this.wfMapService.patch();
    this.addCustomMaterialIcons();
    this.updateService.checkForUpdates();
    this.rofSyncService.start();
    this.checkUserPermissions();

    if (!this.location.path().startsWith('/(root:external')) {
      this.appConfigService.configEmitter.subscribe((config) => {
        this.applicationConfig.version.short =
          config.application.version.replace(/-snapshot/i, '');
        this.applicationConfig.version.long = config.application.version;
        this.applicationConfig.environment =
          config.application.environment.replace(/^.*prod.*$/i, ' ') || ' ';
        this.onResize();
      });
    }
    this.tokenSubscription = this.tokenService.credentialsEmitter.subscribe(
      (creds) => {
        const first = creds.given_name || creds.givenName;
        const last = creds.family_name || creds.familyName;

        this.applicationConfig.userName = `${first} ${last}`;
      },
    );

    this.initAppMenu();
    this.initFooterMenu();

    window['SPLASH_SCREEN'].remove();
    if (localStorage.getItem('dontShowDisclaimer') !== 'true') {
      const dialogRef = this.dialog.open(DisclaimerDialogComponent, {
        autoFocus: false,
        width: '600px',
      });
      this.disclaimerClosed = new Promise<void>((resolve) => {
        dialogRef.afterClosed().subscribe((result) => {
          if (result?.['dontShowAgain']) {
            localStorage.setItem('dontShowDisclaimer', 'true');
          } else {
            localStorage.removeItem('dontShowDisclaimer');
          }
          resolve();
        });
      });
    }

    const mainApp = document.getElementById('main-app');
    if (mainApp) {
      setTimeout(() => {
        mainApp.classList.remove('menu-collapsed');
        mainApp.classList.add('menu-hidden');
        if (document.getElementsByTagName('wf-menu')[0]) {
          (
            document.getElementsByTagName('wf-menu')[0] as HTMLElement
          ).removeAttribute('style');
        }
      }, 200);
    }


    // This breaks desktop. Do not do this if not in mobile!!!
    // Also, we won't know which page people are coming in from, so forcing to
    // the landing page is a bad idea in general...
    if (isMobileView()) {
      // No position is taken at start. Asking here put the Android dialog on top of
      // the Disclaimer, with no reason given. Each screen now asks for itself.
      this.capacitorService.locationNotifications.subscribe(
        (ev: LocationNotification) => {
          this.router.navigate([ResourcesRoutes.ACTIVEWILDFIREMAP], {
            queryParams: {
              ...ev,
              identify: true,
              notification: true,
              time: Date.now(),
            },
          });
        },
      );
    }

    this.router.events
      .pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(() => {
        this.setDefaultMetaTags();
      });
  }

  setDefaultMetaTags() {
    const imageUrl = this.appConfigService.getConfig().application.baseUrl.toString() + 'assets/images/share-wildfire.png';
    this.titleService.setTitle('BC Wildfire Service');

    this.metaService.updateTag({ property: 'og:title', content: 'BC Wildfire Service' });
    this.metaService.updateTag({ property: 'og:image', content: imageUrl });
    this.metaService.updateTag({ property: 'og:site_name', content: 'BC Wildfire Service' });
    this.metaService.updateTag({ property: 'og:description', content: `BC Wildfire Service App` });
    this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.metaService.updateTag({ name: 'twitter:site', content: '@BCGovFireInfo' });
    this.metaService.updateTag({ property: 'twitter:image', content: imageUrl });
  }

  initializeDeepLinks() {
    // add listener to enable Capacitor deep links functionality
    App.addListener('appUrlOpen', (event: URLOpenListenerEvent) => {
      console.log('appUrlOpen: initializing: ', JSON.stringify(event));
      this.zone.run(() => {
        try {
          // remove https:// and http:// from baseUrl
          const domain = this.appConfigService.getConfig().application.baseUrl.replace(/^https?:\/\//i, '');

          // reject if event URL is invalid
          if (!event.url.includes(domain) && !domain.includes('localhost')) {
            console.log('appUrlOpen: returning from initializeDeepLinks function');
            return;
          }

          // form path from URL's path + query parameters
          const url = new URL(event.url);
          const path = url.pathname + url.search;

          // navigate to deep link
          if (path) {
            console.log('appUrlOpen appPath: ', path);
            this.router.navigateByUrl(path);
          }
        } catch (error) {
          console.error('appUrlOpen: error initializing deep links', error);
        }
      });
    });
  }

  isIncidentsPage() {
    return (
      window.location.pathname === '/incidents' ||
      window.location.pathname === '/reportOfFire'
    );
  }

  /** The page fills the screen, with no header and no nav bar. */
  isFullScreenPage() {
    return this.isMobileView() && this.isIncidentsPage();
  }

  getAppStoreLink() {
    if (
      navigator.userAgent.toLowerCase().indexOf('iphone') > -1 ||
      navigator.userAgent.toLowerCase().indexOf('ipad') > -1
    ) {
      return this.appConfigService
        .getConfig()
        .externalAppConfig['appStoreUrl'].toString();
    } else {
      return this.appConfigService
        .getConfig()
        .externalAppConfig['googlePlayUrl'].toString();
    }
  }

  getAppStoreName() {
    if (
      navigator.userAgent.toLowerCase().indexOf('iphone') > -1 ||
      navigator.userAgent.toLowerCase().indexOf('ipad') > -1
    ) {
      return 'App Store';
    } else {
      return 'Google Play';
    }
  }

  download() {
    window.open(this.getAppStoreLink(), '_blank');
  }

  initAppMenu() {
    this.appMenu = [
      new RouterLink(
        'Dashboard',
        '/' + ResourcesRoutes.DASHBOARD,
        'bar_chart',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'Map View',
        '/' + ResourcesRoutes.ACTIVEWILDFIREMAP,
        'map',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'List View',
        '/' + ResourcesRoutes.WILDFIRESLIST,
        'local_fire_department',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'Saved',
        '/' + ResourcesRoutes.SAVED,
        'local_fire_department',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'Resources',
        '/' + ResourcesRoutes.RESOURCES,
        'links',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'Report a Fire',
        '/' + ResourcesRoutes.ROF,
        'links',
        'collapsed',
        this.router,
      ),
      new RouterLink(
        'Contact Us',
        '/' + ResourcesRoutes.CONTACT_US,
        'links',
        'collapsed',
        this.router,
      ),
    ] as unknown as WfMenuItems;
  }

  initFooterMenu() {
    this.footerMenu = (this.applicationConfig.device === 'desktop'
      ? [
        new RouterLink(
          'Home',
          this.appConfigService.getConfig().externalAppConfig['bcGovHomeUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
        new RouterLink(
          'Disclaimer',
          this.appConfigService.getConfig().externalAppConfig['bcwsDisclaimerUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
        new RouterLink(
          'Privacy',
          this.appConfigService.getConfig().externalAppConfig['privacyUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
        new RouterLink(
          'Accessibility',
          this.appConfigService.getConfig().externalAppConfig['accessibleGovernmentUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
        new RouterLink(
          'Copyright',
          this.appConfigService.getConfig().externalAppConfig['copyrightUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
        new RouterLink(
          'Contact Us',
          this.appConfigService.getConfig().externalAppConfig['getHelpUrl'].toString(),
          'home',
          'expanded',
          this.router,
        ),
      ]
      : [
        new RouterLink('Home', '/', 'home', 'hidden', this.router),
      ]) as unknown as WfMenuItems;
  }

  ngAfterViewInit() {
    // Outside the zone. In it, this woke change detection over the whole tree once a
    // second for as long as the app was open, and the tree holds the map. What it
    // computes, lastSyncValue, is not read by any template, so nothing needs the pass.
    this.zone.runOutsideAngular(() => {
      setInterval(() => {
        this.getLastSync();
      }, 1000);
    });

    setTimeout(() => {
      const headerImg = document.getElementsByClassName('bc-logo');
      if (headerImg && headerImg[0]) {
        const node = document.createElement('span');
        node.style.color = '#fcba19';
        node.style.marginLeft = '20px';
        node.append(this.applicationConfig.environment);
        headerImg[0].appendChild(node);
      }
    }, 1000);

    void this.runAppUpdateCheck();
  }

  private async runAppUpdateCheck(): Promise<void> {
    if (!this.appUpdateCheckService.isNativePlatform()) {
      return;
    }

    await this.disclaimerClosed;
    const result = await this.appUpdateCheckService.checkForUpdate();

    this.zone.run(() => {
      if (result.status === 'required') {
        this.updateRequired = true;
        this.updatePlatform = result.platform;
        this.cdr.markForCheck();
      } else if (result.status === 'available') {
        this.dialog
          .open<AppUpdateDialogComponent, undefined, AppUpdateDialogResult>(
            AppUpdateDialogComponent,
            {
              ...noticeDialogConfig,
              disableClose: true,
            },
          )
          .afterClosed()
          .subscribe((choice) => {
            if (choice === 'update') {
              void this.appUpdateCheckService.openStore(result.platform);
            } else {
              void this.appUpdateCheckService.dismissUpdatePrompt(
                result.latestBuild,
              );
            }
          });
      }
    });
  }

  public onUpdateRequiredClick(): void {
    if (this.updatePlatform) {
      void this.appUpdateCheckService.openStore(this.updatePlatform);
    }
  }

  getLastSync() {
    if (!this.lastSyncDate) {
      return '-';
    }
    const now = moment();
    const value = now.diff(this.lastSyncDate, 'second', false);
    if (value > 240) {
      this.lastSyncValue = '240+';
    } else {
      this.lastSyncValue = value.toFixed(0);
    }
  }

  private onSizeChange() {
    setTimeout(() => {
      this.updateMapSize();
      this.initAppMenu();
      this.initFooterMenu();
      this.cdr.detectChanges();

      // on resize, ensure the right main panel css is applied
      // Basically, we want mobile all the time on public and
      // desktop all the time on admin
      const classList = document.getElementById('main-app').classList;
      if (this.isAdminPage() && classList.contains('device-mobile')) {
        classList.remove('device-mobile');
        classList.add('device-desktop');
      } else if (
        !this.isAdminPage() &&
        this.applicationConfig.environment.toLowerCase() === '' &&
        classList.contains('device-desktop')
      ) {
        classList.remove('device-desktop');
        classList.add('device-mobile');
      }
    }, 250);
  }

  storeViewportSize() {
    this.orientation = this.applicationStateService.getOrientation();
  }

  ngOnDestroy() {
    if (this.lastSuccessPollSub) {
      this.lastSuccessPollSub.unsubscribe();
    }
    if (this.tokenSubscription) {
      this.tokenSubscription.unsubscribe();
    }
  }

  checkUserPermissions() {
    this.hasAccess = true;
    this.isLoggedIn = true;
  }

  navigateToBcWebsite() {
    window.open(
      this.appConfigService.getConfig().externalAppConfig['wildfireStatusUrl'].toString(),
      '_blank',
    );
  }

  navigateToFooterPage(event: any) {
    window.open(event.route, '_blank');
  }

  addCustomMaterialIcons() {
    this.matIconRegistry.addSvgIcon(
      ICON.FACEBOOK,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/facebook.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.FACEBOOK_SQUARE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/facebook-square.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.FIRE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.EXCLAMATION_CIRCLE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/exclamation-circle.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.MAP_SIGNS,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/map-signs.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.INCIDENT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/incident.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.ADVISORIES,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/bullhorn.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.EXT_LINK,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/external-link.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.CLOUD_SUN,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/cloud-sun.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.FILTER_CANCEL,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/filter-cancel.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.BOOKMARK,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/bookmark.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.MAP,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/map.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.MAP_HOVER,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/map-hover.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.DOT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/dot.svg',
      ),
    );

    this.matIconRegistry.addSvgIcon(
      ICON.CONTACT_US,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/contact-us.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CAMPING,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/camping.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.LARGER,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/larger.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CAMERA,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/camera.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.IMAGE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/image.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CAMERA_GREY,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/camera-grey.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.IMAGE_GREY,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/image-grey.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.EDIT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/edit.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.LOCATION_OFF,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/location-off.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.DASHBOARD,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/dashboard.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.MORE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/more.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.REPORT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/report.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.SAVED,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/saved.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.ARROW,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/arrow.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CANCEL,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/cancel.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.AREA_RESTRICTION,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/area-restriction.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.BAN,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/ban.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.FIRE_DANGER_VERY_LOW,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire-danger-very-low.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.FIRE_DANGER_LOW,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire-danger-low.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.FIRE_DANGER_MODERATE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire-danger-moderate.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.FIRE_DANGER_HIGH,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire-danger-high.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.FIRE_DANGER_EXTREME,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/fire-danger-extreme.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.ROAD_EVENT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/road-event.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CLOSED_RECREATION_SITE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/closed-recreation-site.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.REGIONAL_DISTRICTS,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/regional-districts.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.BROWN_SQUARE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/brown-square.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.INDIAN_RESERVE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/indian-reserve.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.LOCATION_DISABLED,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/location-disabled.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.LOCATION_ENABLED,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/location-enabled.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CALENDAR,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/calendar.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.ZOOM_IN,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/zoom-in.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.ARROW_LEFT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/arrow-left.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.ARROW_RIGHT,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/arrow-right.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.AGENCY,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/carbon_finance.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CARBON_GAUGE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/carbon_gauge.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.CARBON_LAYER,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/carbon_layers.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.PHONE_SQUARE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/drivebc/phone-square.svg',
      ),
    );
    this.matIconRegistry.addSvgIcon(
      ICON.EXT_LINK_SQUARE,
      this.domSanitizer.bypassSecurityTrustResourceUrl(
        'assets/images/svg-icons/external-link-square.svg',
      ),
    );
  }

  isAdminPage() {
    if (
      this.router.url === '/admin' ||
      this.router.url.includes('/incident?') ||
      this.router.url.includes('?preview=true') ||
      this.router.url === '/error-page'
    ) {
      return true;
    } else {
      return false;
    }
  }

  navigateToBcSupport() {
    const url = this.appConfigService
      .getConfig()
      .externalAppConfig['bcWildFireSupportPage'].toString();
    window.open(url, '_blank');
  }

  logOutCurrentUser() {
    setTimeout(() => {
      this.router.navigate([ResourcesRoutes.SIGN_OUT]);
    }, 100);
  }

  setActive(menuItem: string): void {
    this.activeMenuItem = menuItem;
    switch (menuItem) {
      case 'dashboard':
        this.router.navigate([ResourcesRoutes.DASHBOARD]);
        break;
      case 'map':
        this.router.navigate([ResourcesRoutes.ACTIVEWILDFIREMAP]);
        break;
      case 'reportOfFire':
        this.router.navigate([ResourcesRoutes.ROF]);
        break;
      case 'saved':
        this.router.navigate([ResourcesRoutes.SAVED]);
        break;
      case 'more':
        this.router.navigate([ResourcesRoutes.MORE]);
        break;
      default:
        this.router.navigate([ResourcesRoutes.DASHBOARD]);
    }
  }

  openLink(link: string) {
    if (link === 'Disclaimer') {
      window.open(
        this.appConfigService.getConfig().externalAppConfig['bcwsDisclaimerUrl'].toString(),
        '_blank',
      );
    } else if (link === 'Privacy') {
      window.open(this.appConfigService.getConfig().externalAppConfig['privacyUrl'].toString(), '_blank');
    } else if (link === 'Copyright') {
      window.open(
        this.appConfigService.getConfig().externalAppConfig['copyrightUrl'].toString(),
        '_blank',
      );
    }
  }

  disclaimerText() {
    if (screen.width <= 1200) {
      return 'Legal';
    } else {
      return 'Disclaimer and Legal Links';
    }
  }

  private updateMapSize = function () {
    this.storeViewportSize();
  };
}
