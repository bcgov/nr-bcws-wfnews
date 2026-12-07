import { Location } from '@angular/common';
import {
  AfterContentInit,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  HostBinding,
  OnInit,
  ViewChild,
  ViewContainerRef,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ConfirmationDialogComponent,
  confirmationDialogConfig,
} from '@app/components/common/confirmation-dialog/confirmation-dialog.component';
import { RofCallPage } from '@app/components/report-of-fire/rof-callback-page/rof-call-page.component';
import { isMobileView } from '@app/utils';
import { RoFCommentsPage } from './comment-page/rof-comments-page.component';
import { RoFCompassPage } from './compass-page/rof-compass-page.component';
import { RoFComplexQuestionPage } from './complex-question-page/rof-complex-question-page.component';
import { RoFContactPage } from './contact-page/rof-contact-page.component';
import { RoFDisclaimerPage } from './disclaimer-page/rof-disclaimer-page.component';
import { RoFLocationPage } from './location-page/rof-location-page.component';
import { RoFPermissionsPage } from './permissions-page/rof-permissions-page.component';
import { RoFPhotoPage } from './photo-page/rof-photo-page.component';
import ConfigJson from './report-of-fire.config.json';
import { ReportOfFire } from './reportOfFireModel';
import { RoFReviewPage } from './review-page/rof-review-page.component';
import { RoFSimpleQuestionPage } from './simple-question-page/rof-simple-question-page.component';
import { RoFTitlePage } from './title-page/rof-title-page.component';
import { ConnectivityService } from '@app/services/connectivity.service';
import { ReportOfFireService, RofSubmitResult } from '@app/services/report-of-fire-service';
import { ROF_DISCARD_CONFIRM } from './not-delivered-dialog/rof-not-delivered-dialog.component';
import { originalIdentity, restoreReport } from './restore-report';

enum PageOperation {
  Next = 1,
  Skip,
  previous,
}

/**
 * Report of Fire parent container. This will hold the reportOfFire data
 * (which may move to local storage with the offline support, so a temp thing for now)
 * As well as the create and store the pages for the "wizard"
 */
@Component({
  selector: 'report-of-fire',
  templateUrl: './report-of-fire.component.html',
  styleUrls: ['./report-of-fire.component.scss'],
})
export class ReportOfFirePage implements OnInit, AfterContentInit {
  @ViewChild('dynamic', { static: true, read: ViewContainerRef })
  public dynamicContainer!: ViewContainerRef;

  public reportOfFire: ReportOfFire;
  public pageComponents: Array<ComponentRef<any>> = [];
  public currentPage: ComponentRef<any>;
  public allowExit = false;
  public allowSkip = false;
  public showProgress = false;
  public isEditMode = false;
  public progressSteps = [];
  /** Set by the Review page before it moves on, read by the Confirmation Page. */
  public submitResult: RofSubmitResult;
  /** Set while the user reviews a kept report: the resend keeps its ID and time. */
  public resendOf: { submissionID: string; submittedTimestamp: string } | null = null;

  /**
   * The shell picks its layout with this test, not with a CSS width: a phone on its
   * side is wider than 768px and still has no header. The styles follow the shell.
   */
  @HostBinding('class.rof-desktop')
  get desktopLayout(): boolean {
    return !isMobileView();
  }

  /** Read the step from the page on screen. A counter drifts when a page repeats. */
  get currentStep(): number {
    return this.progressSteps.indexOf(this.currentPage?.instance?.title) + 1;
  }

  constructor(
    private locationService: Location,
    private router: Router,
    protected cdr: ChangeDetectorRef,
    private connectivityService: ConnectivityService,
    protected dialog: MatDialog,
    private route: ActivatedRoute,
    private reportOfFireService: ReportOfFireService,
  ) {
    this.pageComponents = [];
  }

  ngOnInit() {
    // On RoF form startup, we want to load the config json and iterate through the
    // pages. At the current time, page order in the config is the order that will be
    // used by the component, but I'd like to update this so we can put an
    // index in the config rather than rely on order
    for (let index = 0; ConfigJson.pages.length > index; index++) {
      const page = ConfigJson.pages[index];
      let component;
      // Create a new instance of an RoF.
      // This may change to load from local store for offline support in the future
      this.reportOfFire = new ReportOfFire();

      switch (page.type) {
        case 'RoFTitlePage':
          component = this.dynamicContainer.createComponent(RoFTitlePage);
          break;
        case 'RofCallPage':
          component = this.dynamicContainer.createComponent(RofCallPage);
          break;
        case 'RoFDisclaimerPage':
          component = this.dynamicContainer.createComponent(RoFDisclaimerPage);
          break;
        case 'RoFPermissionsPage':
          component = this.dynamicContainer.createComponent(RoFPermissionsPage);
          break;
        case 'RoFSimpleQuestionPage':
          component = this.dynamicContainer.createComponent(
            RoFSimpleQuestionPage,
          );
          break;
        case 'RoFContactPage':
          component = this.dynamicContainer.createComponent(RoFContactPage);
          break;
        case 'RoFLocationPage':
          component = this.dynamicContainer.createComponent(RoFLocationPage);
          break;
        case 'RoFPhotoPage':
          component = this.dynamicContainer.createComponent(RoFPhotoPage);
          break;
        case 'RoFComplexQuestionPage':
          component = this.dynamicContainer.createComponent(
            RoFComplexQuestionPage,
          );
          break;
        case 'RoFCommentsPage':
          component = this.dynamicContainer.createComponent(RoFCommentsPage);
          break;
        case 'RoFReviewPage':
          component = this.dynamicContainer.createComponent(RoFReviewPage);
          break;
        case 'RoFCompassPage':
          component = this.dynamicContainer.createComponent(RoFCompassPage);
          break;
      }

      // ensure we actually have a created component before continuing
      if (component) {
        component.instance.initialize(page, index, this.reportOfFire);

        if (page.showProgress && !this.progressSteps.includes(page.title)) {
          this.progressSteps.push(page.title);
        }
        // button definitions for go back, next question, and skip question.
        component.instance.previous = () => {
          this.selectPage(
            component.instance.previousId,
            PageOperation.previous,
          );
        };
        component.instance.next = () => {
          this.selectPage(component.instance.nextId, PageOperation.Next);
        };
        // on skip, go to the "skip" id. If unset, go to "next" instead. some pages may use a different
        // page on skip vs. next.
        component.instance.skip = () => {
          this.selectPage(
            component.instance.skipId || component.instance.nextId,
            PageOperation.Skip,
          );
        };
        component.instance.close = () => {
          this.exit();
        };

        // Keep track of the component so we can easily page
        this.pageComponents.push(component);
        // and detach it for now, once it's created and initialized
        // we'll reattach later
        this.dynamicContainer.detach(0);
      } else {
        console.warn('Failed to load dynamic RoF page ' + page.type);
      }
    }
  }

  ngAfterContentInit() {
    // Once we're initialized and loaded, select the startup page or, if unset, the first page
    this.currentPage =
      this.pageComponents.find((c) => c.instance.isStartPage) ||
      this.pageComponents[0];
    this.selectPage(this.currentPage.instance.id, PageOperation.Next);
    // The lost-report popup sends the user straight to the call instructions.
    if (this.route.snapshot.queryParamMap.get('page') === 'call-page') {
      this.openCallPage();
    }
    const resend = this.route.snapshot.queryParamMap.get('resend');
    if (resend) {
      this.startResend(resend);
    }
  }

  /** Review report on the popup: the kept report, filled in again, on the Review page. */
  async startResend(submissionID: string) {
    const item = await this.reportOfFireService.keptReport(submissionID);
    if (!item) {
      // Nothing to review, so the call page is the way left to report it.
      this.reportOfFireService.discardNotDelivered([submissionID]);
      this.openCallPage();
      return;
    }
    Object.assign(this.reportOfFire, restoreReport(item));
    this.resendOf = originalIdentity(item);
    this.selectPage('review-page', PageOperation.Next);
    // A map built before the report was filled in shows no fire; a new config rebuilds it.
    const review = this.currentPage.instance as RoFReviewPage;
    if (review.mapConfig) {
      review.loadMap();
    }
  }

  /**
   * Page selection for navigation of the RoF forms
   * @param index The page index. Zero-based
   */
  selectPage(pageId: string, operation: PageOperation, editMode?: boolean) {
    if (!pageId) {
      return;
    }

    // If the container is currently displaying a form, we want to
    // detach it before pushing another one in. Detach, do not destroy
    if (this.dynamicContainer.length > 0) {
      // But, before we detach it, grab the components RoF instance and update to the parent instance
      // just in case of missed changes
      this.updateReportOfFire(
        this.currentPage.instance.reportOfFire,
        this.currentPage.instance.updateAttribute,
      );
      this.dynamicContainer.detach(0);
    }

    // find out what the next page will be
    const nextPage = this.pageComponents.find((c) => c.instance.id === pageId);
    if (!nextPage) {
      console.error(
        'Failed to route to page ' + pageId + ' operation: ' + operation,
      );
      return;
    }

    // Tell the page it is leaving, so it can stop what only a visible page may do.
    this.currentPage?.instance?.onHidden();

    this.currentPage = nextPage;
    // update the component to use the latest parent reportOfFire object, just to be sure
    // all updates are matching on all forms
    this.currentPage.instance.reportOfFire = this.reportOfFire;
    // and finally insert the component into the container
    this.dynamicContainer.insert(this.currentPage.hostView);

    // reload the map in location-page to pick up the distance && compass changes from previous step
    if (pageId === 'location-page') {
      const locationPageComponent = this.currentPage
        .instance as RoFLocationPage;
      if (locationPageComponent.mapConfig) {
        locationPageComponent.loadMapConfig();
      }
    }

    // Every page learns it is on screen. The location page asks for a position here,
    // and the compass page starts to listen to the sensor.
    this.currentPage.instance.onShown();

    if (editMode) {
      this.isEditMode = pageId !== 'review-page';

      switch (pageId) {
        case 'contact-page':
          const contactPageComponent = this.currentPage
            .instance as RoFContactPage;
          contactPageComponent.editMode();
          break;
        case 'location-page':
          const locationPageComponent = this.currentPage
            .instance as RoFLocationPage;
          locationPageComponent.editMode();
          break;
        case 'photo-page':
          const photoPageComponent = this.currentPage.instance as RoFPhotoPage;
          photoPageComponent.editMode();
          break;
        case 'smoke-color-page':
        case 'fire-size-page':
        case 'response-details-page':
        case 'what-is-burning-page':
        case 'infrastructure-details-page':
          const complexQuestionPageComponent = this.currentPage
            .instance as RoFComplexQuestionPage;
          complexQuestionPageComponent.editMode();
          break;

        case 'callback-page':
        case 'visible-flame-page':
        case 'fire-spread-page':
        case 'response-page':
        case 'infrastructure-page':
          const simpleQustionPageComponent = this.currentPage
            .instance as RoFSimpleQuestionPage;
          simpleQustionPageComponent.editMode();
          break;

        case 'comments-page':
          const commentPageComponent = this.currentPage
            .instance as RoFCommentsPage;
          commentPageComponent.editMode();
          break;
        case 'review-page':
          const reviewPageComponent = this.currentPage
            .instance as RoFReviewPage;
          if (reviewPageComponent.mapConfig) {
            // A new config object rebuilds the map.
            reviewPageComponent.loadMap();
          }
          break;
        default:
          return null;
      }
    } else {
      this.isEditMode = false;
    }

    // Check if the component allows for the exit, skip buttons, and will display the progress
    // bar at the bottom
    this.allowExit = this.currentPage.instance.allowExit;
    this.allowSkip = this.currentPage.instance.allowSkip;
    this.showProgress = this.currentPage.instance.showProgress;
    if (this.currentPage.instance.offLineMessage) {
      switch (pageId) {
        case 'first-page':
          const rofTitlePageComponent = this.currentPage
            .instance as RoFTitlePage;
          rofTitlePageComponent.checkOnlineStatus();
          break;
        case 'callback-page':
          const roFSimpleQuestionPageComponent = this.currentPage
            .instance as RoFSimpleQuestionPage;
          roFSimpleQuestionPageComponent.checkOnlineStatus();
          break;
        case 'contact-page':
          const roFContactPageComponent = this.currentPage
            .instance as RoFContactPage;
          roFContactPageComponent.checkOnlineStatus();
          break;
      }
    }

    // And finally, just as a safety (but should not be needed), call a detect changes on the form
    this.cdr.detectChanges();
  }

  /**
   * When a component updates their instance of the RoF form, we want to make sure
   * we're tracking the result of changes in both the parent and the child
   * This will likely move to local store or some better implementation in the
   * future, but I wanted to wait until we also had offline support going before
   * causing a potential local store conflict
   * @param reportOfFire The report of fire from the component
   * @param attribute the attribute that was updated. Can be a string or an array
   * @returns nothing
   */
  updateReportOfFire(
    reportOfFire: ReportOfFire,
    attribute: string | Array<string>,
  ) {
    // If we don't have an attribute that we're targeting for an update, we should just ignore the whole thing
    if (!attribute) {
      return;
    }

    if (Array.isArray(attribute)) {
      for (const att of attribute) {
        this.reportOfFire[att] = reportOfFire[att];
      }
    } else {
      this.reportOfFire[attribute] = reportOfFire[attribute];
    }
  }

  /**
   * Exit ROF form and return to the /map route
   * This may change for mobile vs desktop
   */
  exit() {
    if (this.currentPage.instance.id === 'final-page') {
      //this.router.navigateByUrl('/map')
      this.locationService.back();
    } else if (this.isEditMode && this.currentPage.instance.id !== 'review-page') {
      this.edit('review-page');
      this.isEditMode = false;
      this.cdr.detectChanges();
    } else if (this.resendOf) {
      this.confirmDiscard();
    } else {
      const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
        ...confirmationDialogConfig,
        data: {
          title: 'Are you sure you want to exit?',
          text: 'If you exit, your report will not be saved or submitted.',
          confirmButton: 'Exit',
        },
      });

      dialogRef.afterClosed().subscribe((result) => {
        // A dismissed dialog closes with nothing, and reading through it threw.
        if (result?.confirm) {
          //this.router.navigateByUrl('/dashboard')
          this.locationService.back();
        }
      });
    }
  }

  // Leaving a kept report without Submit or Call is the same as Close on the popup.
  private confirmDiscard() {
    this.dialog
      .open(ConfirmationDialogComponent, { ...confirmationDialogConfig, data: ROF_DISCARD_CONFIRM })
      .afterClosed()
      .subscribe((result) => {
        if (result?.confirm) {
          this.reportOfFireService.discardNotDelivered([this.resendOf.submissionID]);
          this.resendOf = null;
          this.locationService.back();
        }
      });
  }

  /**
   * RoF Container skip handler. This will execute the currently
   * displayed components "skip"
   */
  skip() {
    // The call back pages come last, so their skip goes to the review like any other.
    // A rule left from an older order sent a landscape screen back to the distance page.
    if (
      this.currentPage.instance.nextId ||
      this.currentPage.instance.skipId
    ) {
      this.currentPage.instance.skip();
    }
  }

  /** Cancel on the call page goes back to the page that opened it. */
  openCallPage(returnTo = 'first-page') {
    const callPage = this.pageComponents.find((c) => c.instance.id === 'call-page');
    if (callPage) {
      callPage.instance.previousId = returnTo;
    }
    this.selectPage('call-page', null, false);
  }

  edit(pageId) {
    this.selectPage(pageId, null, true);
    this.showProgress = false;
  }

  exitText() {
    return 'Exit';
  }
}
