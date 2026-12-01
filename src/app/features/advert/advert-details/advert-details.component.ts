import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AdvertMediaService } from '../../advert-media/advert-media.service';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { AdvertService } from '../advert.service';
import { MessagingAccess, UserPlanService } from '../../user-plan/user-plan.service';
import { JoinInspectionDto, RentalApplicationService } from '../../rental-application/rental-application.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { tns } from 'tiny-slider/src/tiny-slider';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AuthLoginService } from '../../auth/auth.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { AdvertViewService } from '../../../shared/services/advert-view.service';
import { RecommendationService } from '../recommendation.service';
import { SeoService } from '../../../shared/services/seo.service';
import { AreaUnitsService } from '../../../shared/services/area-units.service';
import { AgentAccessService } from '../../user-profile/agent-dashboard/agent-access.service';

import { NearbyPlacesPanelComponent } from '../../../shared/components/nearby-places-panel/nearby-places-panel.component';
import { MediaImageDirective } from '../../../shared/directives/media-image.directive';
import { advertRoute } from '../../../shared/routing/advert-link';
import { ToastrService } from 'ngx-toastr';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { AdvertFeatureService } from '../advert-feature.service';
// A type only, so the lazily loaded message page stays out of this bundle.
import type { MessageHandoff } from '../advert-message/advert-message.component';
import { isAddressWithheld } from '../../../shared/common/address-line';

type StreamingProvider = 'youtube' | 'vimeo' | 'direct' | 'other';

interface InspectionSlot {
  id: number;
  advertId: number;
  startDate: string;
  endDate: string;
  registeredUsersCount: number;
  mainApplicants: InspectionApplicant[];
}

interface InspectionApplicant {
  id: number | null;
  fullName: string;
  userName: string;
  email: string;
  profileImage: string;
  userCode: string;
  initials: string;
}

interface StreamingMediaItem {
  provider: StreamingProvider;
  url: string;
  embedUrl: SafeResourceUrl | null;
  host: string;
}

interface PostedUserSummary {
  id: number | null;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  userName: string;
  profileImage: string;
  userCode: string;
}

interface AgentSummary {
  id: number | null;
  name: string;
  title: string;
  domainName: string;
  description: string;
  domainVerified: boolean;

  /** True when the "agency" is really the private seller who posted this. */
  isStandalone: boolean;

  /** Shown on the listing itself, so the agency behind it is visible at a glance. */
  logoImage: string;
}

/** A neighbouring listing, as the strip beside this one draws it. */
interface RelatedProperty {
  id: number;

  /** The public identifier the link is built from. Empty falls back to the id. */
  code: string;

  title: string;
  location: string;
  price: number;
  maxPrice: number | null;
  typeLabel: string;
  image?: string;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  agentName?: string | null;
  agentLogo?: string | null;
  agentColor?: string | null;
  isFeatured: boolean;
  featureType?: string;
  featuredUntil?: string | null;

  /** A sample listing: labelled, and its phone number is not real. */
  isDemo: boolean;
}

@Component({
  selector: 'app-advert-details',
  standalone: true,
  imports: [NearbyPlacesPanelComponent, ...SHARED_IMPORTS, NavbarFullComponent, CommonModule, RouterLink, TranslatePipe, MediaImageDirective],
  templateUrl: './advert-details.component.html',
  styleUrl: './advert-details.component.scss'
})
export class AdvertDetailsComponent {
  /**
   * The advert's own address, for the template.
   *
   * Exposed as a member because a template can only reach what the class
   * exposes - and it is the shared helper rather than a copy, so this page
   * cannot drift back to linking by row id on its own.
   */
  readonly advertRoute = advertRoute;
  /**
   * The advert whose nearby places the panel should load.
   *
   * Read off the loaded details rather than the route, because the route
   * carries an advert code on public links while the panel needs the numeric
   * id. Zero until the details arrive, which is what keeps the panel out of
   * the page while it is still loading.
   */
  get nearbyAdvertId(): number {
    return this.toNumber(this.details?.listingId);
  }


  /**
   * The building's area in the unit this reader uses, with the unit on it.
   *
   * squareMeter is the canonical column; squareFeet is the fallback for rows
   * written before the two were kept in step, when each was typed separately
   * and they could disagree.
   */
  get buildingAreaDisplay(): string {
    const metres = Number(this.details?.squareMeter);

    const canonical = Number.isFinite(metres) && metres > 0
      ? metres
      : this.units.toSquareMetres(this.toNumber(this.details?.squareFeet), 'SquareFeet');

    return this.units.format(canonical, this.units.buildingUnit());
  }

  /**
   * The land, in perches unless the account says otherwise.
   *
   * Stored in square metres and shown bare before this - "505" beside a label
   * that says Land Size, which a buyer here reads as perches. It is twenty.
   */
  get landSizeDisplay(): string {
    return this.units.format(this.toNumber(this.details?.landSize), this.units.landUnit(), 2);
  }

  /** The balcony follows the building's unit; it is part of the building. */
  get balconyDisplay(): string {
    return this.units.format(this.toNumber(this.details?.balconySize), this.units.buildingUnit(), 1);
  }
  @ViewChild('advertSlider', { static: false }) advertSlider?: ElementRef<HTMLElement>;
  slider: any;
  advert: any;
  details: any;
  galleryImages: string[] = [];
  relatedProperties: RelatedProperty[] = [];

  /**
   * The map for this listing, when the seller pinned one.
   *
   * Null when they did not, and the section is then not drawn at all. A map
   * centred on a city because no pin exists looks like a precise answer and is
   * not one - somebody deciding whether to drive out to a viewing deserves
   * either the pin or nothing.
   */
  mapEmbedUrl: SafeResourceUrl | null = null;

  /** The 360 tour the media crew attached, framed above the description. */
  virtualTourUrl: SafeResourceUrl | null = null;

  /** True while the strip is being fetched, so it can hold its place. */
  isLoadingRelated = false;

  /**
   * The visitor has asked for the seller's number.
   *
   * Held rather than shown from the start by default: a number printed on a
   * public listing is a number a scraper has without ever being a buyer.
   * Pressing the button is the ask, and it puts the number on the button.
   *
   * Started already revealed for a visitor who has explicitly saved "Contact
   * number shown initially" in their own settings - see
   * initialContactReveal(). That is still a deliberate act, made once in
   * Settings rather than once per listing, and it is their own account's
   * choice about what they see; it says nothing about whether a stranger's
   * crawler gets the same page, since a crawler has never signed in and saved
   * a preference either. Reading the setting only when it was actually saved
   * (never the in-memory default the Settings screen scaffolds itself with)
   * is what keeps that true - nobody is opted in by simply never having
   * visited Settings.
   */
  isContactRevealed = false;
  streamingMediaItems: StreamingMediaItem[] = [];
  hasAppliedForCurrentAdvert = false;
  isCheckingApplicationState = false;

  /** On somebody else's application for this advert, having taken their invitation. */
  isJointApplicant = false;

  /** The advert is gone, or closed and not ours to see. */
  isUnavailable = false;

  inspectionSlots: InspectionSlot[] = [];
  showInspectionScheduleModal = false;
  selectedInspectionIndex: number | null = null;
  isConfirmingInspection = false;
  inspectionConfirmMessage = '';
  inspectionConfirmError = '';
  showInspectionApplicantsModal = false;
  selectedInspectionApplicants: InspectionApplicant[] = [];
  selectedInspectionApplicantsHeading = '';

  readonly advertTypeLabels: Record<number, string> = {
    1: 'Rental',
    2: 'Sell Auction',
    3: 'Sell Private',
    4: 'Rental Auction',
  };

  readonly propertyTypeLabels: Record<number, string> = {
    1: 'House',
    2: 'Apartment',
    3: 'Apartment Unit',
    4: 'Commercial',
    5: 'Office Complex',
    6: 'Land',
    7: 'Commercial Land',
    8: 'Villa',
    9: 'Bunglow',
    10: 'Room',
    11: 'Studio Apartment',
  };

  private readonly mock = {
    title: 'Modern Property Listing',
    description: 'A well-maintained property in a prime location with practical amenities and easy access to schools, transport, and shopping.',
    address: '12 Green Avenue, Colombo 05',
    minimumValue: 125000,
    maximumValue: 178000,
    price: 149000,
    minRentalDuration: 1,
    bedRooms: 3,
    bathRooms: 2,
    squareFeet: 1450,
    squareMeter: 135,
    yearBuilt: 2018,
    noOfStories: 2,
    floorLevel: 3,
    landSize: 420,
    landShape: 1,
    zoningType: 1,
    ceilingHeight: 3.2,
    ac: true,
    acType: 2,
    acInstallationType: 2,
    heater: true,
    heatedWater: true,
    dishwasher: false,
    petsAllowed: true,
    flooringType: 2,
    solar: true,
    solarType: 1,
    hasWater: true,
    hasOnGridElectricity: true,
    hasGarage: true,
    hasStorageCage: false,
    hasElevator: true,
    isLandApproved: true,
    daysOnMarket: 21,
    pricePerSqft: 189,
    monthlyEstimate: 1497,
  };

  private readonly advertFeatures = inject(AdvertFeatureService);
  private readonly toastr = inject(ToastrService);
  private readonly i18n = inject(I18nService);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private advertService: AdvertService,
    private rentalApplicationService: RentalApplicationService,
    private dialogService: DialogService,
    private sanitizer: DomSanitizer,
    private advertViews: AdvertViewService,
    private recommendations: RecommendationService,
    private userPlans: UserPlanService,
    private seo: SeoService,
    public units: AreaUnitsService,
    private agentAccess: AgentAccessService
  ) { }

  onBookNow(event: Event): void {
    event.preventDefault();

    if (this.isApplyDisabled()) {
      return;
    }
  }

  onApplyNow(event: Event): void {
    event.preventDefault();

    if (this.hasAppliedForCurrentAdvert || this.isCheckingApplicationState) {
      return;
    }

    // Says why rather than doing nothing: a button that ignores a click is
    // indistinguishable from one that is broken.
    if (this.isBlockedByInspection()) {
      this.dialogService.info(this.getInspectionGateMessage(), { title: 'Inspection required' });
      return;
    }

    if (!this.authService.loggedIn()) {
      this.dialogService.info('Please login to apply.', { title: 'Login required' });
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    const advertId = this.toNumber(this.details?.listingId);
    this.router.navigate(['/rentalApplication/new'], {
      queryParams: {
        advertId: advertId > 0 ? advertId : null
      }
    });
  }

  onScheduleInspections(event: Event): void {
    event.preventDefault();

    if (!this.shouldShowScheduleInspectionButton()) {
      return;
    }

    const advertId = this.toNumber(this.details?.listingId);
    if (advertId <= 0) {
      return;
    }

    this.router.navigate(['/advert/details', advertId, 'schedule-inspections']);
  }

  onRequestAdvertMedia(event: Event): void {
    event.preventDefault();

    if (!this.shouldShowAdvertMediaButton() || this.isAdvertMediaComplete()) {
      return;
    }

    const advertId = this.toNumber(this.details?.listingId);
    if (advertId <= 0) {
      return;
    }

    this.router.navigate(['/advert-media/select', advertId]);
  }

  ngOnInit() {
    // Which units this reader uses, before any figure is drawn.
    this.units.load().subscribe();

    this.isContactRevealed = this.initialContactReveal();

    this.route.params.subscribe((params) => {
      this.advert = null; // Clear previous data
      this.details = null;
      this.galleryImages = [];
      this.relatedProperties = [];
      this.hasAppliedForCurrentAdvert = false;
      this.isCheckingApplicationState = false;
      this.isJointApplicant = false;
      this.isUnavailable = false;
      this.inspectionSlots = [];
      this.showInspectionScheduleModal = false;
      this.selectedInspectionIndex = null;
      this.isConfirmingInspection = false;
      this.inspectionConfirmMessage = '';
      this.inspectionConfirmError = '';
      const id = params['id'];
      this.routeIdentifier = String(id ?? '').trim();

      if (id) {
        this.getAdvert(id);
      }
    });

    this.settleReturnFromStripe();
  }

  /**
   * Stripe sends a buyer back here with ?promoted=1&session_id=... after paying
   * for a promotion, or ?promoted=0 after cancelling.
   *
   * Nothing used to read those. The promotion waited for Stripe's webhook, so
   * somebody who had just paid came back to their listing looking exactly as
   * before, with no word either way - and where the webhook could not arrive
   * at all, it stayed that way. Now the payment is confirmed with the server,
   * which asks Stripe itself, and the listing is reloaded once it is promoted.
   *
   * The markers are taken out of the address first, so a refresh or a copied
   * link does not repeat any of this. Repeating would be harmless - the server
   * applies a payment once - but the message would show again.
   */
  private settleReturnFromStripe(): void {
    const query = this.route.snapshot.queryParamMap;
    const promoted = query.get('promoted');

    if (promoted === null) {
      return;
    }

    const sessionId = String(query.get('session_id') ?? '').trim();

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { promoted: null, session_id: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });

    if (promoted !== '1' || !sessionId) {
      this.toastr.info(this.i18n.t('wizard.promoteCancelled'));
      return;
    }

    this.advertFeatures.confirm(sessionId).subscribe({
      next: (result) => {
        if (result?.status === 'applied') {
          this.toastr.success(this.i18n.t('wizard.promoteLive'));

          // Shows the badge and the run's end date straight away. The server
          // has already refreshed its cached copy of this advert.
          if (this.routeIdentifier) {
            this.getAdvert(this.routeIdentifier);
          }
          return;
        }

        this.toastr.info(this.i18n.t('wizard.promotePending'));
      },
      error: () => this.toastr.warning(this.i18n.t('wizard.promoteCheckFailed'))
    });
  }

  /** The identifier this page was opened with, so a numeric one can be replaced. */
  private routeIdentifier = '';

  /**
   * Puts the advert's code in the address bar when the link used its row id.
   *
   * Every link the site builds now uses the code, but not every link into the
   * site is one the site built: a bookmark, a notification sent before this
   * changed, a "back to advert" button inside the media or application flows
   * whose only identifier is the numeric route parameter it was given. Those
   * still open the right advert and then leave a row id on screen, in the
   * address the visitor copies and shares.
   *
   * Rewritten rather than redirected: replaceUrl leaves no history entry, so
   * Back still goes where the visitor came from instead of bouncing off this
   * page. Query parameters are carried over - Stripe returns to
   * ?promoted=1&session_id=... and dropping those would lose the message the
   * page is about to show.
   *
   * Only ever code-for-number, and only when the two differ, so it cannot run
   * twice or fight the router.
   */
  private useCodeInAddress(): void {
    const code = String(this.advert?.advertCode ?? '').trim();

    if (!code || !this.routeIdentifier || code === this.routeIdentifier) {
      return;
    }

    // A code in the address already - nothing to correct. Only a bare row id
    // is replaced.
    if (!/^\d+$/.test(this.routeIdentifier)) {
      return;
    }

    this.routeIdentifier = code;

    this.router.navigate(['/advert', 'details', code], {
      queryParams: this.route.snapshot.queryParams,
      replaceUrl: true
    });
  }

  getAdvert(id: string) {
    this.advertService.getAdvertById(id).subscribe({
      next: (data) => {
        // Nothing back means gone, or a let property that is only its
        // poster's to open. Said plainly, rather than filling the page with
        // the placeholder details it would otherwise show.
        if (!data?.responseBody?.content) {
          this.isUnavailable = true;
          return;
        }

        this.advert = data.responseBody.content;
        this.hydrateDetails();

        // Before anything else reads the address: a row id in it is replaced
        // by the advert's code, so the page the visitor copies or shares is
        // the public one.
        this.useCodeInAddress();

        this.describePageForSearch();

        // Reported once the advert is known, by its row id.
        //
        // It used to be reported from the route parameter before the fetch, on
        // the reasoning that an opened page is a view either way. That stopped
        // working when the parameter became a code: the tracking route is
        // constrained to a long, so a code 404s - and a 404 anywhere sends the
        // whole page to the error screen. The id is only knowable after the
        // advert comes back.
        this.advertViews.track(this.toNumber(this.details?.listingId) || null);
        this.recordViewSignal();
        this.checkIfAlreadyAppliedForCurrentAdvert();
        setTimeout(() => {
          this.initSlider();
        }, 0);
      },
      error: (err) => {
        console.error('Error fetching advert:', err);
      },
    });
  }

  /**
   * Tells the recommender what was opened.
   *
   * Separate from the view counter, which only counts. This one carries what
   * the property actually is, which is the whole basis of the next
   * suggestion - a count says an advert is popular, this says what somebody
   * is looking for.
   *
   * After hydration, so it reports the resolved values rather than whichever
   * of a dozen field spellings the payload happened to use.
   */
  private recordViewSignal(): void {
    const address = this.advert?.property?.address || this.advert?.address || {};

    this.recommendations.record({
      action: 'view',
      advertId: this.details?.listingId || null,
      suburb: address?.cityName || address?.city || null,
      district: address?.district || address?.stateOrProvince || null,
      propertyType: this.propertyTypeLabels[this.details?.propertyType] || null,
      bedrooms: this.details?.bedRooms || null,

      // 1 and 4 are the rental forms; everything else is a sale.
      listingType: this.details?.advertType === 1 || this.details?.advertType === 4 ? 'Rent' : 'Sale',
      price: this.details?.price || this.details?.minimumPrice || null
    });
  }

  /**
   * Tells a search engine and a link preview what this page is.
   *
   * A listing is the page worth being found for, so it gets the most care: the
   * title carries the address and what is being offered, the description is the
   * listing's own words, and the JSON-LD block is what turns a plain blue link
   * into a result with a price and a photograph on it.
   *
   * The canonical is the code URL, never the numeric one. Both resolve, which
   * is deliberate so existing links keep working - but two addresses for one
   * page is duplicate content unless one of them is declared the real one.
   */
  private describePageForSearch(): void {
    const d = this.details;

    if (!d) {
      return;
    }

    const code = String(this.advert?.advertCode ?? '').trim();
    const identifier = code || String(this.toNumber(d.listingId) || '');
    const offer = this.isRentalType() ? 'for rent' : 'for sale';

    // The listing's own title and what is being offered, and nothing else.
    //
    // The address used to be appended too, which read as a duplicate whenever
    // the title was already an address - which it usually is - and pushed the
    // whole thing past what a search result displays, so it was cut mid-street.
    // The address is still in the description and the structured data, where
    // there is room for it.
    this.seo.apply({
      title: `${d.title} ${offer}`,
      description: String(d.description || '').trim(),
      canonicalPath: identifier ? `/advert/details/${identifier}` : undefined,
      image: this.galleryImages[0],
      type: 'product',

      // An advert nobody can see yet has nothing to offer a search engine, and
      // indexing it would produce a result that 404s for everybody else.
      noIndex: this.isAwaitingApproval()
    });

    this.seo.setStructuredData(this.buildListingStructuredData(identifier, offer));
  }

  /**
   * schema.org for one listing.
   *
   * Modelled as a Product with an Offer rather than a bare Residence: the price
   * is the fact that earns the rich result, and only an Offer can carry it.
   * Fields that are genuinely unknown are left out rather than guessed - a
   * fabricated value in structured data is worse than an absent one, and gets
   * the markup ignored wholesale if it disagrees with the page.
   */
  private buildListingStructuredData(identifier: string, offer: string): unknown {
    const d = this.details;

    if (!d) {
      return null;
    }

    const price = this.toNumber(d.minimumValue ?? d.price);

    const data: any = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: d.title,
      description: String(d.description || '').trim() || undefined,
      category: this.getPropertyTypeLabel(),
      url: identifier ? `https://sewili.com/advert/details/${identifier}` : undefined,
      image: this.galleryImages.length ? this.galleryImages : undefined,
      sku: identifier || undefined
    };

    if (price > 0) {
      data.offers = {
        '@type': 'Offer',
        price,
        priceCurrency: 'LKR',
        availability: d.closedAs
          ? 'https://schema.org/SoldOut'
          : 'https://schema.org/InStock',
        url: data.url
      };
    }

    const address = String(d.addressText || '').trim();

    if (address) {
      data.brand = undefined;
      data.additionalProperty = [{
        '@type': 'PropertyValue',
        name: 'Address',
        value: address
      }];
    }

    // Room counts, where the property actually has them.
    const rooms: any[] = [];

    if (this.toNumber(d.bedRooms) > 0) {
      rooms.push({ '@type': 'PropertyValue', name: 'Bedrooms', value: this.toNumber(d.bedRooms) });
    }

    if (this.toNumber(d.bathRooms) > 0) {
      rooms.push({ '@type': 'PropertyValue', name: 'Bathrooms', value: this.toNumber(d.bathRooms) });
    }

    if (rooms.length) {
      data.additionalProperty = [...(data.additionalProperty || []), ...rooms];
    }

    return data;
  }

  private hydrateDetails(): void {
    const ad = this.advert || {};
    const property = ad.property || ad || {};
    const address = property.address || ad.address || {};

    const advertType = this.parseAdvertType(this.pick(ad.advertType, property.advertType), 3);
    const propertyType = this.parsePropertyType(this.pick(property.propertyType, property.type, ad.propertyType), 1);

    this.details = {
      advertType,
      propertyType,
      title: this.pick(ad.title, property.title, this.mock.title),
      description: this.pick(ad.description, property.description, this.mock.description),
      addressText: this.resolveAddressText(address),
      hasPinnedLocation: this.hasPin(address),
      addressCountry: this.pick(address?.country, 'Sri Lanka'),
      minimumPrice: this.toNumber(this.pick(ad.minimumPrice, ad.minimumValue, property.value, property.minimumPrice, this.mock.minimumValue)),
      maximumPrice: this.toNumber(this.pick(ad.maximumPrice, ad.maximumValue, property.maximumPrice, this.mock.maximumValue)),
      minimumValue: this.toNumber(this.pick(ad.minimumValue, property.minimumValue, this.mock.minimumValue)),
      maximumValue: this.toNumber(this.pick(ad.maximumValue, property.maximumValue, this.mock.maximumValue)),
      price: this.toNumber(this.pick(ad.price, property.price, ad.minimumPrice, property.value, 0)),
      // No mock fallback for either of these two.
      //
      // pick() takes the first value that is not empty, so a property with no
      // strata levy and no balcony was being shown the sample numbers - a
      // rental with "$120" of corporate fees and a 14 sq ft balcony it does
      // not have, printed as fact on somebody's listing. Neither field is
      // asked for any more (the levy only on a sale), so nearly every new
      // advert would have hit that fallback. Absent now reads as absent: the
      // row is left out.
      corporateFees: this.toNumber(this.pick(ad.corporateFees, property.corporateFees)),
      minRentalDuration: this.toNumber(this.pick(ad.minRentalDuration, property.minRentalDuration, this.mock.minRentalDuration)),
      bedRooms: this.toNumber(this.pick(ad.bedRooms, property.bedRooms, this.mock.bedRooms)),
      bathRooms: this.toNumber(this.pick(ad.bathRooms, property.bathRooms, this.mock.bathRooms)),
      squareFeet: this.toNumber(this.pick(ad.squareFeet, property.squareFeet, this.mock.squareFeet)),
      squareMeter: this.toNumber(this.pick(ad.squareMeter, property.squareMeter, this.mock.squareMeter)),
      yearBuilt: this.toNumber(this.pick(ad.yearBuilt, property.yearBuilt, this.mock.yearBuilt)),
      noOfStories: this.toNumber(this.pick(ad.noOfStories, property.noOfStories, this.mock.noOfStories)),
      floorLevel: this.toNumber(this.pick(ad.floorLevel, property.floorLevel, this.mock.floorLevel)),
      landSize: this.toNumber(this.pick(ad.landSize, property.landSize, this.mock.landSize)),
      landShape: this.toNumber(this.pick(ad.landShape, property.landShape, this.mock.landShape)),
      zoningType: this.toNumber(this.pick(ad.zoningType, property.zoningType, this.mock.zoningType)),
      ceilingHeight: this.toNumber(this.pick(ad.ceilingHeight, property.ceilingHeight, this.mock.ceilingHeight)),
      balconySize: this.toNumber(this.pick(ad.balconySize, property.balconySize)),

      // Left as it arrives, including absent. Nought is not a period, so it is
      // not defaulted to monthly here - see rentPeriodLabel().
      rentalFrequency: this.toNumber(this.pick(ad.rentalFrequency, property.rentalFrequency)),

      // The promotion. No mock fallback and no default: an advert claiming a
      // promotion nobody bought is worse than one that says nothing.
      isFeatured: this.toBool(ad.isFeatured),
      isDemo: this.toBool(ad.isDemo),
      featureType: String(this.pick(ad.featureType, '') ?? ''),
      featuredUntil: this.pick(ad.featuredUntil, null),
      ac: this.toBool(this.pick(ad.ac, property.ac, this.mock.ac)),
      acType: this.toNumber(this.pick(ad.acType, property.acType, this.mock.acType)),
      acInstallationType: this.toNumber(this.pick(ad.acInstallationType, property.acInstallationType, this.mock.acInstallationType)),
      heater: this.toBool(this.pick(ad.heater, property.heater, this.mock.heater)),
      heatedWater: this.toBool(this.pick(ad.heatedWater, property.heatedWater, this.mock.heatedWater)),
      dishwasher: this.toBool(this.pick(ad.dishwasher, property.dishwasher, this.mock.dishwasher)),
      petsAllowed: this.toBool(this.pick(ad.petsAllowed, property.petsAllowed, this.mock.petsAllowed)),
      flooringType: this.toNumber(this.pick(ad.flooringType, property.flooringType, this.mock.flooringType)),
      solar: this.toBool(this.pick(ad.solar, property.solar, this.mock.solar)),
      solarType: this.toNumber(this.pick(ad.solarType, property.solarType, this.mock.solarType)),
      hasWater: this.toBool(this.pick(ad.hasWater, property.hasWater, this.mock.hasWater)),
      hasOnGridElectricity: this.toBool(this.pick(ad.hasOnGridElectricity, property.hasOnGridElectricity, this.mock.hasOnGridElectricity)),
      // No mock fallback. The chip lights up when this is true, so the sample
      // value put a certificate on every listing that had never stated one -
      // and unlike a missing balcony size, that is a claim about paperwork
      // somebody buying the place would rely on. Not stated reads as not
      // stated: the chip renders unlit.
      hasCoC: this.toBool(this.pick(ad.hasCoC, property.hasCoC)),
      hasGarage: this.toBool(this.pick(ad.hasGarage, property.hasGarage, this.mock.hasGarage)),
      hasStorageCage: this.toBool(this.pick(ad.hasStorageCage, property.hasStorageCage, this.mock.hasStorageCage)),
      hasElevator: this.toBool(this.pick(ad.hasElevator, property.hasElevator, this.mock.hasElevator)),
      isLandApproved: this.toBool(this.pick(ad.isLandApproved, property.isLandApproved, this.mock.isLandApproved)),
      // None of these has a mock fallback: each is a claim about the place -
      // a pool, an architect, parking for twenty - and a sample value would
      // make it for every listing that never stated it.
      isLandscaped: this.toBool(this.pick(ad.isLandscaped, property.isLandscaped)),
      isArchitectureDesigned: this.toBool(this.pick(ad.isArchitectureDesigned, property.isArchitectureDesigned)),
      hasSwimmingPool: this.toBool(this.pick(ad.hasSwimmingPool, property.hasSwimmingPool)),
      hasServantQuarters: this.toBool(this.pick(ad.hasServantQuarters, property.hasServantQuarters)),
      hasParkingSpace: this.toBool(this.pick(ad.hasParkingSpace, property.hasParkingSpace)),
      accessRoadWidth: this.toNumber(this.pick(ad.accessRoadWidth, property.accessRoadWidth)),
      parkingCapacity: this.toNumber(this.pick(ad.parkingCapacity, property.parkingCapacity)),
      furnishingStatus: this.toNumber(this.pick(ad.furnishingStatus, property.furnishingStatus)),
      daysOnMarket: this.toNumber(this.pick(ad.daysOnMarket, property.daysOnMarket, this.mock.daysOnMarket)),
      pricePerSqft: this.toNumber(this.pick(ad.pricePerSqft, property.pricePerSqft, this.mock.pricePerSqft)),
      monthlyEstimate: this.toNumber(this.pick(ad.monthlyEstimate, property.monthlyEstimate, this.mock.monthlyEstimate)),
      featuredVideoUrl: this.pick(
        ad.featuredVideoUrl,
        ad.FeaturedVideoUrl,
        property.featuredVideoUrl,
        property.FeaturedVideoUrl,
        null
      ),
      // The short code a person quotes to support. Shown under the title, and
      // deliberately not the slug in the URL, which nobody can read out.
      advertPublicCode: String(this.pick(ad.advertPublicCode, ad.AdvertPublicCode, '') ?? '').trim(),
      listingId: this.toNumber(this.pick(ad.id, property.id, 0)),
      createdBy: this.toNumber(this.pick(ad.createdBy, property.createdBy, ad.postedUser?.id, 0)),
      createdOn: this.pick(ad.createdOn, property.createdOn, null),
      updatedOn: this.pick(ad.updatedOn, property.updatedOn, null),
      isActive: this.toBool(this.pick(ad.isActive, property.isActive, true)),
      isAuction: this.toBool(this.pick(ad.isAuction, false)),
      minimumRentalPeriod: this.toNumber(this.pick(ad.minimumRentalPeriod, ad.minRentalDuration, 0)),
      imageCount: Array.isArray(ad.files) ? ad.files.length : this.galleryImages.length,
      // The number typed on THIS advert's form, not the account's own number.
      //
      // It lives on the address row (property.address.phone) rather than on
      // the advert or the property - the server has always sent it there,
      // under Property.Address.Phone - but this mapping was reading
      // property.phone, one level too shallow, so every advert on the site
      // read as having no number however many people had typed one at
      // posting time. Confirmed against the database: every advert currently
      // in it has one; none of them were ever shown.
      //
      // The posted user's own phone is kept as a last resort for the rare
      // advert whose address predates this column being asked for.
      contactPhone: this.toPhone(this.pick(
        ad.phone, property.phone, address?.phone, address?.Phone,
        ad.postedUser?.phoneNumber, ad.postedUser?.phone, null)),
      postedUser: this.mapPostedUser(ad.postedUser),
      agent: this.mapAgent(ad.agent),

      // The inspection gate, decided by the server and reported here. The same
      // three values the application endpoint checks before it accepts
      // anything, so the button and the endpoint cannot disagree.
      isInspectionRequired: this.toBool(this.pick(ad.isInspectionRequired, ad.IsInspectionRequired, false)),
      hasAttendedInspection: this.toBool(this.pick(ad.hasAttendedInspection, ad.HasAttendedInspection, false)),
      firstInspectionStartDate: this.pick(ad.firstInspectionStartDate, ad.FirstInspectionStartDate, null)
    };

    this.galleryImages = this.resolveImageList(ad);
    this.details.imageCount = this.details.imageCount > 0 ? this.details.imageCount : this.galleryImages.length;
    this.mapEmbedUrl = this.buildMapEmbedUrl(address);
    this.loadRelatedProperties();
    this.streamingMediaItems = this.buildStreamingMediaItems(this.details.featuredVideoUrl);
    this.loadMediaTaken();
    this.virtualTourUrl = this.buildVirtualTourUrl(this.pick(ad.virtualTourUrl, ad.VirtualTourUrl, null));
    this.inspectionSlots = this.mapInspectionSlots(ad);
    this.ensureAgencyAdminKnown();
  }

  private mapInspectionSlots(ad: any): InspectionSlot[] {
    const raw = ad?.inspections ?? ad?.Inspections ?? ad?.property?.inspections ?? ad?.property?.Inspections ?? [];
    if (!Array.isArray(raw)) {
      return [];
    }

    return raw
      .map((item: any) => ({
        id: this.toNumber(item?.id ?? item?.Id),
        advertId: this.toNumber(item?.advertId ?? item?.AdvertId),
        startDate: String(item?.startDate ?? item?.StartDate ?? '').trim(),
        endDate: String(item?.endDate ?? item?.EndDate ?? '').trim(),
        registeredUsersCount: this.toNumber(item?.registeredUsersCount ?? item?.RegisteredUsersCount ?? item?.registeredCount ?? item?.RegisteredCount),
        mainApplicants: this.extractInspectionApplicants(item)
      }))
      .filter((slot: InspectionSlot) => slot.startDate !== '' && !Number.isNaN(new Date(slot.startDate).getTime()))
      .map((slot: InspectionSlot) => ({
        ...slot,
        registeredUsersCount: slot.registeredUsersCount > 0 ? slot.registeredUsersCount : slot.mainApplicants.length
      }))
      .sort((a: InspectionSlot, b: InspectionSlot) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  }

  private extractInspectionApplicants(item: any): InspectionApplicant[] {
    const rawApplicants = this.pickApplicantArray(item);
    return rawApplicants
      .filter((applicant: any) => this.isMainApplicant(applicant))
      .map((applicant: any) => this.mapInspectionApplicant(applicant))
      .filter((applicant: InspectionApplicant) => applicant.fullName !== '' || applicant.email !== '' || applicant.userName !== '');
  }

  private pickApplicantArray(item: any): any[] {
    const direct = item?.registeredUsers
      ?? item?.RegisteredUsers
      ?? item?.applicants
      ?? item?.Applicants
      ?? item?.joinedUsers
      ?? item?.JoinedUsers
      ?? item?.appliedUsers
      ?? item?.AppliedUsers
      ?? item?.users
      ?? item?.Users;

    if (Array.isArray(direct)) {
      return direct;
    }

    const applications = item?.rentalApplications ?? item?.RentalApplications;
    if (Array.isArray(applications)) {
      return applications
        .map((application: any) => application?.mainApplicant ?? application?.MainApplicant ?? application?.applicant ?? application?.Applicant ?? application?.user ?? application?.User ?? application)
        .filter(Boolean);
    }

    return [];
  }

  private isMainApplicant(applicant: any): boolean {
    const flag = applicant?.isMainApplicant ?? applicant?.IsMainApplicant ?? applicant?.mainApplicant ?? applicant?.MainApplicant;
    return flag === undefined || flag === null ? true : Boolean(flag);
  }

  private mapInspectionApplicant(applicant: any): InspectionApplicant {
    const firstName = String(applicant?.firstName ?? applicant?.FirstName ?? '').trim();
    const lastName = String(applicant?.lastName ?? applicant?.LastName ?? '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim()
      || String(applicant?.fullName ?? applicant?.FullName ?? applicant?.name ?? applicant?.Name ?? applicant?.userName ?? applicant?.UserName ?? applicant?.username ?? '').trim();

    return {
      id: this.toNullableNumber(applicant?.id ?? applicant?.Id),
      fullName: fullName || 'Registered user',
      userName: String(applicant?.userName ?? applicant?.UserName ?? applicant?.username ?? '').trim(),
      email: String(applicant?.email ?? applicant?.Email ?? applicant?.emailAddress ?? applicant?.EmailAddress ?? '').trim(),
      profileImage: String(applicant?.profileImageRelative ?? applicant?.ProfileImageRelative ?? applicant?.profileImage ?? applicant?.ProfileImage ?? '').trim(),
      userCode: String(applicant?.userCode ?? applicant?.UserCode ?? '').trim(),
      initials: this.buildApplicantInitials(fullName || 'Registered user')
    };
  }

  private buildApplicantInitials(name: string): string {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (parts.length === 0) {
      return 'RU';
    }

    return parts.map((part) => part.charAt(0).toUpperCase()).join('');
  }

  /**
   * Loads the listings shown beside this one.
   *
   * These were three invented properties - the same three names, the same three
   * prices derived from this advert's, and all three wearing this advert's own
   * photograph. They looked like real listings and led nowhere, which is worse
   * than showing nothing.
   *
   * Quiet on failure. The strip decorates a page that is complete without it,
   * so a request that does not come back costs three cards and never an error
   * in front of somebody reading a listing.
   */
  /** Puts the number on the button, and the other way of reaching them beside it. */
  /**
   * Whether to skip the click, per the visitor's own saved setting.
   *
   * `userProfileSettings` in localStorage is the same blob the Settings page
   * writes - see UserSettingsComponent.contactVisibilityOptions - and is
   * deliberately read raw rather than through a shared service: it is a
   * single boolean-shaped preference with one writer and one reader, and a
   * service would be a second place for the string 'show' to be spelled
   * differently from the first.
   *
   * True only for an explicit, persisted "show" - never for the absence of a
   * choice. The Settings component's own settings object defaults its
   * in-memory contactVisibility to 'show' before anybody has saved anything,
   * which is a scaffold value for the form and not a decision; treating that
   * default as consent would auto-reveal every number to every visitor who
   * has simply never opened Settings, which is everyone on a first visit.
   */
  private initialContactReveal(): boolean {
    if (typeof localStorage === 'undefined') {
      return false;
    }

    try {
      const raw = localStorage.getItem('userProfileSettings');

      if (!raw) {
        return false;
      }

      const parsed = JSON.parse(raw);
      return parsed?.contactVisibility === 'show';
    } catch {
      return false;
    }
  }

  /**
   * Shows the number. On a demo listing the visitor is told first that it is
   * not a real advert and the number will not reach anybody - said before the
   * number appears, not after somebody has already rung it.
   */
  async revealContact(): Promise<void> {
    if (this.details?.isDemo) {
      await this.dialogService.warning(this.i18n.t('advert.demoPhone'), {
        title: this.i18n.t('advert.demoTitle'),
        confirmText: this.i18n.t('advert.demoUnderstood')
      });
    }

    this.isContactRevealed = true;
  }

  /**
   * Opens a conversation with whoever listed this.
   *
   * The advert is carried through so the thread opens already knowing what it
   * is about - neither side should have to say "regarding your Colombo flat"
   * before anything useful is written.
   */
  messageSeller(): void {
    const advertId = this.toNumber(this.details?.listingId);

    if (advertId <= 0) {
      return;
    }

    // Only the advert is carried. The page resolves who listed it for itself,
    // which is both fewer moving parts and the reason the recipient cannot be
    // swapped by editing the address bar.
    const destination = `/advert/message/${advertId}`;

    // Somebody signed out is sent to sign in first, and comes back here. The
    // paywall is a question about an account, so there is nothing to ask until
    // there is one.
    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], { queryParams: { returnUrl: destination } });
      return;
    }

    // Asked before the composer opens rather than after they have written
    // something. Being told the message cannot be sent is a great deal worse
    // once it exists.
    this.userPlans.getMessagingAccess(advertId).subscribe((access: MessagingAccess) => {
      if (access.canMessage) {
        // Who posted it goes along in navigation state, not the address: the
        // page can start loading the conversation at once instead of after
        // fetching this advert again, and still checks the advert itself.
        this.router.navigate(['/advert', 'message', advertId], {
          state: { messageTo: this.messageHandoff(advertId) }
        });
        return;
      }

      this.router.navigate(['/plans'], {
        queryParams: { reason: 'messaging', returnUrl: destination }
      });
    });
  }

  private loadRelatedProperties(): void {
    const advertId = this.toNumber(this.details?.listingId);

    if (advertId <= 0) {
      this.relatedProperties = [];
      return;
    }

    this.isLoadingRelated = true;

    this.advertService.getRelatedAdverts(advertId, 6).subscribe({
      next: (response: any) => {
        this.isLoadingRelated = false;

        const rows = response?.responseBody?.content ?? [];
        this.relatedProperties = (Array.isArray(rows) ? rows : []).map((row: any) => this.toRelatedProperty(row));
      },
      error: () => {
        this.isLoadingRelated = false;
        this.relatedProperties = [];
      }
    });
  }

  private toRelatedProperty(row: any): RelatedProperty {
    const suburb = this.pick(row?.suburb, null);
    const district = this.pick(row?.district, null);

    return {
      code: String(row?.advertCode ?? row?.AdvertCode ?? '').trim(),
      id: this.toNumber(row?.id),
      title: this.pick(row?.title, 'Listing'),
      location: [suburb, district].filter(Boolean).join(', ') || 'Location on listing',
      price: this.toNumber(row?.price),
      maxPrice: row?.maxPrice == null ? null : this.toNumber(row.maxPrice),
      typeLabel: this.pick(row?.propertyType, row?.listingType, 'Property'),
      image: this.pick(row?.image, null) || undefined,
      bedrooms: row?.bedrooms == null ? null : this.toNumber(row.bedrooms),
      bathrooms: row?.bathrooms == null ? null : this.toNumber(row.bathrooms),
      area: row?.area == null ? null : this.toNumber(row.area),
      agentName: this.pick(row?.agentName, null),
      agentLogo: this.pick(row?.agentLogo, null),
      agentColor: this.pick(row?.agentColor, null),
      isFeatured: row?.isFeatured === true,
      isDemo: row?.isDemo === true
    };
  }

  private resolveImageList(ad: any): string[] {
    const files = Array.isArray(ad?.files) ? ad.files : [];
    const fileUrls = files
      .map((file: any) => this.pick(file?.absolutePath, file?.relativeUrl, file?.url, null))
      .filter((url: string | null) => !!url) as string[];

    if (fileUrls.length > 0) {
      return fileUrls;
    }

    const cover = this.pick(ad?.coverImage, ad?.imageUrl, null);
    return cover ? [cover] : [];
  }

  /**
   * Whether the seller actually dropped a pin on this listing.
   *
   * Both halves must be present and numeric. A blank string, a null, or a
   * stray "0" from a form that submitted before the map loaded would all
   * otherwise put the marker in the Gulf of Guinea, which is a confident
   * answer to a question nobody asked.
   */
  private hasPin(address: any): boolean {
    const lat = Number(String(address?.lat ?? '').trim());
    const lng = Number(String(address?.long ?? '').trim());

    return Number.isFinite(lat) && Number.isFinite(lng)
      && !(lat === 0 && lng === 0)
      && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  }

  /**
   * The embedded map, or null when there is no pin.
   *
   * Deliberately not falling back to a search by address text, which is what
   * the property page does. There the map is one of several facts on a record;
   * here it is the answer to "where is this", and a pin the seller placed is a
   * different claim from a geocoder's guess at a street name. Showing the
   * guess in the same frame would make the two indistinguishable.
   *
   * bypassSecurityTrustResourceUrl because Angular will not put an arbitrary
   * URL in an iframe src otherwise. Safe here: the coordinates are numbers
   * checked by hasPin, and they are the only part of the URL that varies.
   */
  /**
   * The attached virtual tour, ready for the frame - or null, and no section.
   *
   * Only the media crew and admins can set it, and the API only accepts these
   * hosts. Checked again here anyway, because this is the line that hands the
   * address to bypassSecurityTrustResourceUrl: whatever passes it is framed on
   * the page as if Sewili had put it there.
   */
  private buildVirtualTourUrl(raw: unknown): SafeResourceUrl | null {
    const value = String(raw ?? '').trim();

    if (!value) {
      return null;
    }

    const parsed = this.tryParseUrl(value);

    if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port
      || !AdvertDetailsComponent.TOUR_HOSTS.includes(parsed.hostname.toLowerCase())) {
      return null;
    }

    return this.sanitizer.bypassSecurityTrustResourceUrl(parsed.href);
  }

  /** Where a tour may come from. Kept in step with VirtualTourLink.AllowedHosts on the API. */
  private static readonly TOUR_HOSTS = ['kuula.co', 'www.kuula.co', 'my.matterport.com'];

  private buildMapEmbedUrl(address: any): SafeResourceUrl | null {
    if (!this.hasPin(address)) {
      return null;
    }

    const lat = encodeURIComponent(String(address.lat).trim());
    const lng = encodeURIComponent(String(address.long).trim());

    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://maps.google.com/maps?q=${lat},${lng}&z=15&output=embed`
    );
  }

  private resolveAddressText(address: any): string {
    // A withheld address carries a generated unit code and "Unknown Street"
    // only to keep its row unique. Shown, they read "WJKU5H3R Unknown Street,
    // Polgasowita" - the area is what the owner agreed to share.
    const withheld = isAddressWithheld(address);
    const unit = withheld ? '' : this.toText(this.pick(address?.unit, address?.unitNo));
    const street = withheld ? '' : this.toText(this.pick(address?.street));
    const city = this.toText(this.pick(address?.cityName, address?.city));
    const state = this.toText(this.pick(address?.stateOrProvince));
    const postal = this.toText(this.pick(address?.postalCode));

    const text = `${unit ? `${unit} ` : ''}${street}${street && city ? ', ' : ''}${city}${city && state ? ', ' : ''}${state}${postal ? ` ${postal}` : ''}`.trim();
    return text || 'Address not available';
  }

  private pick(...values: any[]): any {
    for (const value of values) {
      if (value !== null && value !== undefined && value !== '') {
        return value;
      }
    }
    return null;
  }

  private toNumber(value: any): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private parseAdvertType(value: any, fallback: number): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      rental: 1,
      sellauction: 2,
      sellprivate: 3,
      rentalauction: 4,
    };

    return map[key] || fallback;
  }

  private parsePropertyType(value: any, fallback: number): number {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }

    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    const map: Record<string, number> = {
      house: 1,
      apartment: 2,
      apartmentunit: 3,
      commercial: 4,
      officecomplex: 5,
      land: 6,
      commercialland: 7,
      villa: 8,
      bunglow: 9,
      bungalow: 9,
      room: 10,
      studioapartment: 11,
      property: 1,
    };

    return map[key] || fallback;
  }

  private toBool(value: any): boolean {
    return Boolean(value);
  }

  private toPhone(value: any): string {
    return String(value ?? '').trim();
  }

  private toText(value: unknown): string {
    return String(value ?? '').trim();
  }

  /** What the message page needs to open the conversation before it has the advert. */
  private messageHandoff(advertId: number): MessageHandoff | null {
    const poster: PostedUserSummary | undefined = this.details?.postedUser;
    const userId = Number(poster?.id ?? 0) || 0;

    if (userId <= 0) {
      return null;
    }

    return {
      advertId,
      userId,
      name: poster?.fullName ?? '',
      image: poster?.profileImage ?? '',
      agency: this.details?.agent?.title || this.details?.agent?.name || ''
    };
  }

  private mapPostedUser(postedUser: any): PostedUserSummary {
    const firstName = String(postedUser?.firstName ?? '').trim();
    const lastName = String(postedUser?.lastName ?? '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim()
      || String(postedUser?.userName ?? '').trim()
      || 'Advert Owner';

    return {
      id: this.toNullableNumber(postedUser?.id),
      firstName,
      lastName,
      fullName,
      email: String(postedUser?.email ?? '').trim(),
      userName: String(postedUser?.userName ?? '').trim(),
      // The absolute URL first.
      //
      // profileImageRelative is a storage key - "Agents//Agent/2/profile/x.jpg"
      // - and putting it in a src resolves it against the current route, so
      // every advert page was requesting /Agents//Agent/2/... , getting a 404
      // and drawing a broken image where the seller's face should be. It was
      // preferred here because ?? only falls through on null, and the key is
      // always present beside the URL that works.
      profileImage: String(postedUser?.profileImage || postedUser?.profileImageRelative || '').trim(),
      userCode: String(postedUser?.userCode ?? '').trim(),
    };
  }

  private mapAgent(agent: any): AgentSummary {
    return {
      id: this.toNullableNumber(agent?.id),
      name: String(agent?.name ?? '').trim(),
      title: String(agent?.title ?? '').trim(),
      domainName: String(agent?.domainName ?? '').trim(),
      description: String(agent?.description ?? '').trim(),
      domainVerified: Boolean(agent?.domainVerified),
      isStandalone: Boolean(agent?.isStandalone),

      // Falls back to the profile picture: an agency that set one but never got
      // round to a separate logo still gets its own face on the listing.
      logoImage: String(agent?.logoImage ?? agent?.profileImage ?? '').trim(),
    };
  }

  /**
   * The agency mark to put on this listing, if there is one.
   *
   * Empty for a private seller: registration gives every seller an Agent row,
   * so the presence of one says nothing on its own.
   */
  getAgentLogo(): string {
    const agent = this.details?.agent;

    if (!agent || agent.isStandalone) {
      return '';
    }

    return agent.logoImage;
  }

  private toNullableNumber(value: any): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  getContactPhone(): string {
    const phone = String(this.details?.contactPhone ?? '').trim();
    return phone || 'Not available';
  }

  getContactTelHref(): string {
    const phone = String(this.details?.contactPhone ?? '').trim();
    if (!phone) {
      return '/contact';
    }
    return `tel:${phone.replace(/\s+/g, '')}`;
  }

  hasContactPhone(): boolean {
    return String(this.details?.contactPhone ?? '').trim().length > 0;
  }

  getAgentTitle(): string {
    const title = String(this.details?.agent?.title ?? '').trim();
    const name = String(this.details?.agent?.name ?? '').trim();
    return title || name || 'Real Estate Agent';
  }

  private buildStreamingMediaItems(raw: unknown): StreamingMediaItem[] {
    const urlList = this.extractMediaUrls(raw);
    return urlList.map(url => this.mapStreamingItem(url));
  }

  private extractMediaUrls(raw: unknown): string[] {
    const chunks = Array.isArray(raw)
      ? raw.map(item => String(item ?? ''))
      : [String(raw ?? '')];

    const tokens = chunks
      .flatMap(chunk => chunk.split(/[\n,;]+/g))
      .map(item => item.trim())
      .filter(item => item !== '');

    const seen = new Set<string>();
    const normalized: string[] = [];

    for (const token of tokens) {
      const value = this.normalizeUrl(token);
      if (!value || seen.has(value)) {
        continue;
      }
      seen.add(value);
      normalized.push(value);
    }

    return normalized;
  }

  private mapStreamingItem(url: string): StreamingMediaItem {
    const parsed = this.tryParseUrl(url);
    const host = parsed?.host || 'media link';

    const youtubeId = this.extractYoutubeId(parsed);
    if (youtubeId) {
      return {
        provider: 'youtube',
        url,
        embedUrl: this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${youtubeId}`),
        host
      };
    }

    const vimeoId = this.extractVimeoId(parsed);
    if (vimeoId) {
      return {
        provider: 'vimeo',
        url,
        embedUrl: this.sanitizer.bypassSecurityTrustResourceUrl(`https://player.vimeo.com/video/${vimeoId}`),
        host
      };
    }

    if (this.isDirectVideoFile(parsed)) {
      return {
        provider: 'direct',
        url,
        embedUrl: null,
        host
      };
    }

    return {
      provider: 'other',
      url,
      embedUrl: null,
      host
    };
  }

  private normalizeUrl(value: string): string | null {
    const candidate = value.trim();
    if (!candidate) {
      return null;
    }

    if (/^https?:\/\//i.test(candidate)) {
      return candidate;
    }

    if (/^www\./i.test(candidate)) {
      return `https://${candidate}`;
    }

    return null;
  }

  private tryParseUrl(value: string): URL | null {
    try {
      return new URL(value);
    } catch {
      return null;
    }
  }

  private extractYoutubeId(url: URL | null): string | null {
    if (!url) {
      return null;
    }

    const host = url.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      return url.pathname.split('/').filter(Boolean)[0] || null;
    }

    if (!host.includes('youtube.com')) {
      return null;
    }

    if (url.searchParams.get('v')) {
      return url.searchParams.get('v');
    }

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'embed' || parts[0] === 'shorts') {
      return parts[1] || null;
    }

    return null;
  }

  private extractVimeoId(url: URL | null): string | null {
    if (!url || !url.hostname.toLowerCase().includes('vimeo.com')) {
      return null;
    }

    const parts = url.pathname.split('/').filter(Boolean);
    const id = parts.reverse().find(part => /^\d+$/.test(part));
    return id || null;
  }

  private isDirectVideoFile(url: URL | null): boolean {
    if (!url) {
      return false;
    }

    return /\.(mp4|webm|ogg|m3u8)(\?.*)?$/i.test(url.pathname + url.search);
  }

  getAdvertTypeLabel(): string {
    return this.advertTypeLabels[this.details?.advertType] || 'Advert';
  }

  getPropertyTypeLabel(): string {
    return this.propertyTypeLabels[this.details?.propertyType] || 'Property';
  }

  getPrimaryPrice(): number {
    const minPrice = this.getMinPrice();
    if (this.isRentalOnly()) {
      return minPrice || this.details?.price || this.details?.minimumValue || 0;
    }
    return minPrice || this.details?.price || this.details?.minimumValue || 0;
  }

  private static readonly RENT_PERIOD_KEYS: Record<number, string> = {
    1: 'form.perWeek',
    2: 'form.perMonth',
    3: 'form.perQuarter',
    4: 'form.perYear'
  };

  /**
   * The period a rent covers, as a suffix - "per week", "per month".
   *
   * Only where the advert actually states one. A rental posted before the form
   * asked carries no period, and a recommendation card is built from a cached
   * summary that does not include it; in both cases the price is shown bare,
   * exactly as it is shown today, rather than being labelled with a period
   * nobody chose. Inventing "per month" for an advert that turns out to be a
   * weekly holiday let is the mistake this whole field exists to prevent.
   */
  rentPeriodLabel(): string {
    if (!this.isRentalType()) {
      return '';
    }

    const frequency = this.toNumber(this.details?.rentalFrequency);

    return AdvertDetailsComponent.RENT_PERIOD_KEYS[frequency] ?? '';
  }

  /**
   * What the owner paid for, said on the advert's own page.
   *
   * The page had no sign of a promotion at all - the badge, the highlight and
   * the run-until line all read a flag the detail projection never filled in,
   * so every advert reported itself unpromoted however much had been paid,
   * while its own card in the search results said the opposite.
   *
   * Liveness is decided here rather than trusted: the flag stays set after the
   * run ends and the cache-worker clears it on the hour, so between those two
   * moments the flag is true and the promotion is over. An absent FeaturedUntil
   * means an open-ended run, which is the one case where the flag alone
   * decides.
   */
  promotionLabel(): string {
    if (this.details?.isFeatured !== true) {
      return '';
    }

    const until = this.details?.featuredUntil;

    if (until) {
      const ends = new Date(until).getTime();

      if (!Number.isFinite(ends) || ends <= Date.now()) {
        return '';
      }
    }

    const labels: Record<string, string> = {
      Urgent: 'Urgent',
      FeaturedBatch: 'Featured',
      Spotlight: 'Spotlight',
      Showcase: 'Showcase'
    };

    return labels[String(this.details?.featureType ?? '')] ?? 'Promoted';
  }

  getPriceBadge(): string {
    if (this.details?.isAuction) {
      return 'Auction';
    }
    return this.isRentalAdvertisement() ? 'For Rent' : 'For Sale';
  }

  isRentalOnly(): boolean {
    return Number(this.details?.advertType || 0) === 1;
  }

  isRentalAdvertisement(): boolean {
    const advertType = Number(this.details?.advertType || 0);
    return advertType === 1 || advertType === 4;
  }

  isRentalType(): boolean {
    return this.isRentalAdvertisement();
  }

  shouldShowApplyButton(): boolean {
    const advertType = Number(this.details?.advertType || 0);
    return (advertType === 1 || advertType === 4) && !this.isAdvertOwner();
  }

  isApplyDisabled(): boolean {
    return this.hasAppliedForCurrentAdvert
      || this.isCheckingApplicationState
      || this.isBlockedByInspection();
  }

  /**
   * Whether this advert takes applications only from people who have been to an
   * inspection, and this visitor has not been marked as one of them.
   *
   * Being marked present is the whole of it, and the clock has no say: somebody
   * shown the property on the Tuesday before the Saturday open house has seen
   * it, and the person who showed them said so. The slot's own time only
   * decides what an unmarked applicant is told.
   *
   * A visitor who is not signed in is not blocked here. They see the ordinary
   * apply button, which sends them to sign in - being told to attend an
   * inspection before being told to log in is an odd order to learn things in,
   * and the server refuses either way.
   */
  isBlockedByInspection(): boolean {
    if (!this.details?.isInspectionRequired || !this.authService.loggedIn()) {
      return false;
    }

    return this.details?.hasAttendedInspection !== true;
  }

  /** True once the earliest inspection on this advert is in the past. */
  private hasFirstInspectionPassed(): boolean {
    const start = this.details?.firstInspectionStartDate;

    if (!start) {
      return false;
    }

    const startedAt = new Date(start).getTime();

    return Number.isFinite(startedAt) && startedAt <= Date.now();
  }

  /**
   * Which of the two waits somebody is in, said plainly.
   *
   * A disabled button with no reason reads as a broken page, and the two states
   * need different things from the reader: one is a date to turn up on, the
   * other is a landlord who has not marked the register yet.
   */
  getInspectionGateMessage(): string {
    if (!this.isBlockedByInspection()) {
      return '';
    }

    if (!this.details?.firstInspectionStartDate) {
      return 'This landlord takes applications only from people marked as having attended an inspection. None is scheduled yet.';
    }

    if (!this.hasFirstInspectionPassed()) {
      return `Attend the inspection on ${this.formatInspectionDate(this.details.firstInspectionStartDate)} to apply.`;
    }

    return 'You can apply once your attendance at an inspection has been recorded.';
  }

  getApplyButtonTitle(): string {
    if (this.isCheckingApplicationState) {
      return 'Checking application status...';
    }

    if (this.isBlockedByInspection()) {
      return this.getInspectionGateMessage();
    }

    if (this.hasAppliedForCurrentAdvert) {
      return this.isJointApplicant
        ? 'You are a joint applicant on an application for this property'
        : 'You already applied for this advert';
    }

    return 'Start application';
  }

  getApplyButtonLabel(): string {
    if (this.isCheckingApplicationState) {
      return 'Checking...';
    }

    return this.hasAppliedForCurrentAdvert ? 'Applied' : 'Apply Now';
  }

  getApplyButtonSubLabel(): string {
    if (this.isCheckingApplicationState) {
      return 'Loading your applications';
    }

    if (this.hasAppliedForCurrentAdvert) {
      return this.isJointApplicant ? 'Joint applicant' : 'Application submitted';
    }

    if (this.isBlockedByInspection()) {
      if (!this.details?.firstInspectionStartDate) {
        return 'Inspection required';
      }

      return this.hasFirstInspectionPassed() ? 'Attendance not recorded' : 'Attend the inspection';
    }

    return 'Start application';
  }

  shouldShowScheduleInspectionButton(): boolean {
    return this.authService.loggedIn() && this.isAdvertOwner();
  }

  shouldShowAdvertMediaButton(): boolean {
    return this.authService.loggedIn() && this.isAdvertOwner();
  }

  /** What this advert already has on order: a 360 tour, a video, or both. */
  mediaTaken = { has360: false, hasVideo: false };
  private mediaTakenFor = 0;
  private readonly mediaOrders = inject(AdvertMediaService);

  /** Both ordered: nothing left to order, so the button is switched off. */
  isAdvertMediaComplete(): boolean {
    return this.mediaTaken.has360 && this.mediaTaken.hasVideo;
  }

  /** Asked once per advert, and only of its owner, who is the one who can order. */
  private loadMediaTaken(): void {
    const advertId = this.toNumber(this.details?.listingId);

    if (advertId <= 0 || advertId === this.mediaTakenFor || !this.shouldShowAdvertMediaButton()) {
      return;
    }

    this.mediaTakenFor = advertId;
    this.mediaTaken = { has360: false, hasVideo: false };
    this.mediaOrders.getTaken(advertId).subscribe((taken) => this.mediaTaken = taken);
  }

  hasScheduledInspections(): boolean {
    return this.inspectionSlots.length > 0;
  }

  shouldShowInspectionScheduleButton(): boolean {
    return this.authService.loggedIn() && this.hasScheduledInspections();
  }

  isInspectionScheduleClickable(): boolean {
    // The owner created the slots, so they only view them (not clickable). An
    // applicant has nothing left to register for either, and every remaining
    // slot may already have passed.
    return !this.isAdvertOwner()
      && !this.hasAppliedForCurrentAdvert
      && this.inspectionSlots.some((slot) => this.canJoinInspectionSlot(slot));
  }

  /** Every inspection time on this advert has finished. */
  haveAllInspectionsPassed(): boolean {
    return this.inspectionSlots.length > 0
      && this.inspectionSlots.every((slot) => this.isInspectionSlotPast(slot));
  }

  getInspectionScheduleButtonLabel(): string {
    if (this.haveAllInspectionsPassed()) {
      return 'Inspection dates expired';
    }

    const count = this.inspectionSlots.length;
    return count === 1 ? '1 inspection time' : `${count} inspection times`;
  }

  /**
   * Why the card can or cannot be opened, for whoever is looking.
   *
   * It used to say "You scheduled these slots" whenever it could not be
   * opened - which is only true for the owner. A visitor looking at an advert
   * whose viewings were all last month was told they had scheduled them.
   * There are four different reasons, and each gets its own words.
   */
  getInspectionScheduleButtonSubLabel(): string {
    if (this.isInspectionScheduleClickable()) {
      return 'Tap to pick a time';
    }

    const passed = this.haveAllInspectionsPassed();

    if (this.isAdvertOwner()) {
      return passed ? 'Schedule new times for viewers' : 'You scheduled these slots';
    }

    if (this.hasAppliedForCurrentAdvert) {
      return 'You have already applied';
    }

    if (this.hasBeenMarkedInspected()) {
      return 'You have already viewed this property';
    }

    if (passed) {
      return this.inspectionSlots.length === 1
        ? 'The inspection time has passed'
        : `All ${this.inspectionSlots.length} times have passed`;
    }

    return 'No inspection times are open';
  }

  openInspectionScheduleModal(event: Event): void {
    event.preventDefault();

    if (!this.shouldShowInspectionScheduleButton() || !this.isInspectionScheduleClickable()) {
      return;
    }

    // Preselect the first slot somebody could actually take, rather than the
    // first in the list - which may be last week's.
    const firstOpen = this.inspectionSlots.findIndex((slot) => this.canJoinInspectionSlot(slot));

    this.selectedInspectionIndex = firstOpen >= 0 ? firstOpen : null;
    this.inspectionConfirmMessage = '';
    this.inspectionConfirmError = '';
    this.showInspectionScheduleModal = true;
  }

  // True when the logged-in user created this advert (owner cannot join inspections).
  isInspectionOwner(): boolean {
    return this.isAdvertOwner();
  }

  /**
   * A slot that has already finished.
   *
   * Measured from the end rather than the start, so somebody arriving at 12:30
   * for a twelve-to-one viewing can still register - it is happening, not past.
   * Falls back to the start where a slot carries no end.
   */
  isInspectionSlotPast(slot: InspectionSlot): boolean {
    const finishesAt = new Date(slot.endDate || slot.startDate).getTime();

    return Number.isFinite(finishesAt) && finishesAt <= Date.now();
  }

  /**
   * Whether this visitor can still register for a slot.
   *
   * Four reasons they cannot, and they are different in kind: the advert is
   * theirs, so there is nobody to register with; the inspection has been and
   * gone; they have already applied, and an application is the thing the
   * viewing was leading to; or they have already been marked as having seen the
   * property, which is the same thing arriving one step earlier.
   */
  canJoinInspectionSlot(slot: InspectionSlot): boolean {
    return !this.isInspectionOwner()
      && !this.hasAppliedForCurrentAdvert
      && !this.hasBeenMarkedInspected()
      && !this.isInspectionSlotPast(slot);
  }

  /**
   * Somebody running the viewings has recorded this visitor as having seen the
   * property.
   *
   * Held against the advert rather than the slot: having been shown the house
   * once is what the landlord asked for, so a second registration adds nothing
   * and would only muddle a register somebody has already marked. The apply
   * button is the thing that opens instead.
   */
  private hasBeenMarkedInspected(): boolean {
    return this.details?.hasAttendedInspection === true;
  }

  /** Why a slot cannot be joined, for the button's tooltip. */
  getInspectionSlotTitle(slot: InspectionSlot): string {
    if (this.isInspectionOwner()) {
      return 'You created this advert';
    }

    if (this.isInspectionSlotPast(slot)) {
      return 'This inspection has already taken place';
    }

    if (this.hasAppliedForCurrentAdvert) {
      return 'You have already applied for this property';
    }

    if (this.hasBeenMarkedInspected()) {
      return 'You are marked as having attended an inspection for this property';
    }

    return 'Join this inspection';
  }

  // Non-owners can join a specific slot; opens the confirm modal preselected to it.
  openInspectionModalForSlot(index: number, event: Event): void {
    event.preventDefault();

    if (!this.authService.loggedIn() || this.isAdvertOwner()) {
      return;
    }

    if (index < 0 || index >= this.inspectionSlots.length) {
      return;
    }

    if (!this.canJoinInspectionSlot(this.inspectionSlots[index])) {
      return;
    }

    this.selectedInspectionIndex = index;
    this.inspectionConfirmMessage = '';
    this.inspectionConfirmError = '';
    this.showInspectionScheduleModal = true;
  }

  openInspectionApplicantsModal(slot: InspectionSlot, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    this.selectedInspectionApplicants = slot.mainApplicants;
    this.selectedInspectionApplicantsHeading = this.formatInspectionDate(slot.startDate);
    this.showInspectionApplicantsModal = true;
  }

  closeInspectionScheduleModal(): void {
    this.showInspectionScheduleModal = false;
    this.isConfirmingInspection = false;
  }

  closeInspectionApplicantsModal(): void {
    this.showInspectionApplicantsModal = false;
    this.selectedInspectionApplicants = [];
    this.selectedInspectionApplicantsHeading = '';
  }

  /**
   * Who may be told how many people registered for an inspection.
   *
   * Not the visitor picking a time. Who else is coming is the seller's business
   * and, for the people who registered, nobody else's - and the count is the
   * door to their names, since it is the button that opens the list. Two people
   * see it: whoever created the advert, because they are hosting the thing, and
   * the administrator of the agency the advert belongs to, because then the
   * advert is the agency's rather than one lister's.
   */
  canSeeInspectionRegistrations(): boolean {
    if (!this.authService.loggedIn()) {
      return false;
    }

    return this.isAdvertOwner() || this.isAdminOfAdvertAgency();
  }

  /**
   * A tenant admin, and of this advert's agency rather than of some other one.
   *
   * The id match is the whole of it. Every agency has administrators, so the
   * role on its own would show one agency's registrations to the administrator
   * of the agency down the road.
   */
  private isAdminOfAdvertAgency(): boolean {
    const status = this.agentAccess.status();

    if (status?.isTenantAdmin !== true) {
      return false;
    }

    const agencyId = this.getAdvertAgencyId();

    if (agencyId === null) {
      return false;
    }

    // The agency they administer. employer is the verified one only, and stands
    // in for an API that does not send agentId yet.
    const administers = status.agentId ?? status.employer?.agentId ?? null;

    return administers !== null && administers === agencyId;
  }

  /**
   * The agency this advert belongs to, or null when it belongs to a person.
   *
   * Registration gives every seller an Agent row, so having one says nothing at
   * all; isStandalone is what separates an agency from that bookkeeping.
   */
  private getAdvertAgencyId(): number | null {
    const agent = this.details?.agent;

    if (!agent || agent.isStandalone) {
      return null;
    }

    return this.toNullableNumber(agent.id);
  }

  /**
   * Asks who this person is, once, and only where the answer changes the page.
   *
   * The status call is authenticated and costs a round trip, so a visitor
   * reading a private seller's advert never makes it - which is most of the
   * traffic this page carries. The owner does not need it either: they can
   * already see the count by being the owner.
   */
  private ensureAgencyAdminKnown(): void {
    if (!this.authService.loggedIn()
      || this.agentAccess.status() !== null
      || this.getAdvertAgencyId() === null
      || this.isAdvertOwner()) {
      return;
    }

    this.agentAccess.refresh().subscribe();
  }

  getInspectionRegisteredUsersLabel(slot: InspectionSlot): string {
    const count = slot.registeredUsersCount;
    return count === 1 ? '1 registered user' : `${count} registered users`;
  }

  selectInspectionSlot(index: number): void {
    const slot = this.inspectionSlots[index];

    if (!slot || !this.canJoinInspectionSlot(slot)) {
      return;
    }

    this.selectedInspectionIndex = index;
    this.inspectionConfirmError = '';
  }

  isInspectionSlotSelected(index: number): boolean {
    return this.selectedInspectionIndex === index;
  }

  confirmInspectionSlot(): void {
    if (this.isConfirmingInspection) {
      return;
    }

    if (this.selectedInspectionIndex === null || !this.inspectionSlots[this.selectedInspectionIndex]) {
      this.inspectionConfirmError = 'Please select an inspection time to continue.';
      return;
    }

    const slot = this.inspectionSlots[this.selectedInspectionIndex];
    if (!slot || slot.id <= 0) {
      this.inspectionConfirmError = 'Unable to identify this inspection time. Please refresh and try again.';
      return;
    }

    const advertId = slot.advertId > 0 ? slot.advertId : this.toNumber(this.details?.listingId);
    if (advertId <= 0) {
      this.inspectionConfirmError = 'Unable to identify this advert. Please refresh and try again.';
      return;
    }

    const payload: JoinInspectionDto = {
      InspectionId: slot.id,
      AdvertId: advertId
    };

    this.isConfirmingInspection = true;
    this.inspectionConfirmError = '';
    this.inspectionConfirmMessage = '';

    this.rentalApplicationService.joinInspection(payload).subscribe({
      next: () => {
        this.isConfirmingInspection = false;
        this.inspectionConfirmMessage = 'You have agreed to this inspection time. The owner will be notified.';
      },
      error: (error) => {
        this.isConfirmingInspection = false;
        this.inspectionConfirmError = String(
          error?.error?.responseBody?.description?.[0]
          ?? error?.error?.message
          ?? 'Failed to confirm inspection time. Please try again.'
        ).trim();
      }
    });
  }

  formatInspectionDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }
    return date.toLocaleDateString('en-GB', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: '2-digit'
    });
  }

  formatInspectionTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return date.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatInspectionRange(slot: InspectionSlot): string {
    const start = this.formatInspectionTime(slot.startDate);
    const end = slot.endDate ? this.formatInspectionTime(slot.endDate) : '';
    return end ? `${start} - ${end}` : start;
  }

  private isAdvertOwner(): boolean {
    // A visitor is nobody's owner, whatever a past sign-in left in storage: an
    // expired session keeps authUser/userName around after isLoggedIn is gone,
    // and that used to show "Edit ad" to a signed-out browser.
    if (!this.authService.loggedIn()) {
      return false;
    }

    const currentTokens = this.getCurrentUserTokens();
    if (currentTokens.length === 0) {
      return false;
    }

    const ownerTokens = this.getAdvertOwnerTokens();
    if (ownerTokens.length === 0) {
      return false;
    }

    return ownerTokens.some((token) => currentTokens.includes(token));
  }

  private getCurrentUserTokens(): string[] {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }

    const authUserRaw = localStorage.getItem('authUser') || sessionStorage.getItem('authUser');
    let authUser: any = null;
    if (authUserRaw) {
      try {
        authUser = JSON.parse(authUserRaw);
      } catch {
        authUser = null;
      }
    }

    return this.normalizeTokens([
      authUser?.id,
      authUser?.Id,
      authUser?.userId,
      authUser?.UserId,
      authUser?.documentId,
      authUser?.DocumentId,
      authUser?.userName,
      authUser?.username,
      authUser?.userCode,
      authUser?.email,
      localStorage.getItem('documentId'),
      localStorage.getItem('userName'),
      localStorage.getItem('email'),
      sessionStorage.getItem('documentId'),
      sessionStorage.getItem('userName')
    ]);
  }

  private getAdvertOwnerTokens(): string[] {
    const ad = this.advert || {};
    const property = ad.property || {};
    const postedUser = ad.postedUser || {};

    return this.normalizeTokens([
      ad.createdBy,
      ad.CreatedBy,
      ad.createdByUserName,
      ad.createdByUserId,
      ad.postedUserId,
      ad.userId,
      property.createdBy,
      postedUser.id,
      postedUser.documentId,
      postedUser.userName,
      postedUser.username,
      postedUser.userCode,
      postedUser.email
    ]);
  }

  private normalizeTokens(values: any[]): string[] {
    const tokens: string[] = [];
    for (const value of values) {
      const token = String(value ?? '').trim().toLowerCase();
      if (token && token !== '0' && token !== 'null' && token !== 'undefined' && !tokens.includes(token)) {
        tokens.push(token);
      }
    }
    return tokens;
  }

  shouldShowMaxPrice(): boolean {
    const max = Number(this.details?.maximumPrice || this.details?.maximumValue || 0);
    const min = Number(this.details?.minimumPrice || this.details?.minimumValue || 0);
    return !this.isRentalOnly() && max > 0 && max >= min;
  }

  getMinPrice(): number {
    return Number(this.details?.minimumPrice || this.details?.minimumValue || 0);
  }

  getMaxPrice(): number {
    return Number(this.details?.maximumPrice || this.details?.maximumValue || 0);
  }

  hasPriceRange(): boolean {
    return this.getMaxPrice() > this.getMinPrice() && this.getMinPrice() > 0;
  }

  getPriceSpread(): number {
    return Math.max(this.getMaxPrice() - this.getMinPrice(), 0);
  }

  getPriceSpreadPercent(): number {
    const min = this.getMinPrice();
    if (min <= 0) {
      return 0;
    }
    return (this.getPriceSpread() / min) * 100;
  }

  getCurrencySymbol(): string {
    const country = String(this.details?.addressCountry || '').toLowerCase();
    return country.includes('sri lanka') ? 'Rs.' : '$';
  }

  getStatusLabel(): string {
    if (this.isAwaitingApproval()) {
      return 'Pending Approval';
    }

    return this.details?.isActive ? 'Active Listing' : 'Inactive Listing';
  }

  /**
   * An unpublished advert the signed in user owns is waiting on a moderator,
   * not switched off. Only the owner is told that: to anyone else the advert
   * simply is not listed.
   */
  isAwaitingApproval(): boolean {
    return this.details?.isActive === false && this.isAdvertOwner();
  }

  /**
   * Whether to offer Edit: the same ownership test as the banner above, which
   * matches the signed-in account's userName (and ids) against the poster's.
   */
  canEditAdvert(): boolean {
    return this.toNumber(this.details?.listingId) > 0 && this.isAdvertOwner();
  }

  formatListingDate(value: unknown): string {
    const text = String(value ?? '').trim();
    if (!text) {
      return 'N/A';
    }

    const date = new Date(text);
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    return date.toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit'
    });
  }

  private getSelectedPropertyType(): number {
    return Number(this.details?.propertyType || 0);
  }

  showBedBathRooms(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showSizeFields(): boolean {
    return this.getSelectedPropertyType() > 0;
  }

  showYearBuilt(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showNoOfStories(): boolean {
    return [1, 2, 3, 4, 5, 8, 9].includes(this.getSelectedPropertyType());
  }

  showFloorLevel(): boolean {
    return [2, 3, 5, 11].includes(this.getSelectedPropertyType());
  }

  showHasElevator(): boolean {
    return this.showNoOfStories() && Number(this.details?.noOfStories || 0) > 1;
  }

  showLandOnlyFields(): boolean {
    return [6, 7].includes(this.getSelectedPropertyType());
  }

  showLandSize(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  showCeilingHeight(): boolean {
    return [4, 5].includes(this.getSelectedPropertyType());
  }

  /**
   * Shown only where there is one.
   *
   * The post form no longer asks for a balcony size, so the property type on
   * its own stopped being evidence that a balcony exists - it would have put
   * an empty row on every apartment. Adverts that carry the measurement from
   * before still show it.
   */
  showBalconySize(): boolean {
    return [1, 2, 3, 8, 11].includes(this.getSelectedPropertyType())
      && this.toNumber(this.details?.balconySize) > 0;
  }

  /**
   * A levy belongs to a sale, and only where the advert actually states one.
   * The rental side of the site never collects it.
   */
  showCorporateFees(): boolean {
    return !this.isRentalType()
      && [2, 3, 4, 11].includes(this.getSelectedPropertyType())
      && this.toNumber(this.details?.corporateFees) > 0;
  }

  showHasGarage(): boolean {
    return [1, 4, 8, 9].includes(this.getSelectedPropertyType());
  }

  showHasStorageCage(): boolean {
    return [2, 3, 4, 5, 11].includes(this.getSelectedPropertyType());
  }

  // The same type rules as the advert form, so the page shows a chip for
  // exactly the questions the poster was asked.

  /** Anything with its own land - the types the land size is asked of. */
  showLandscaped(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  /** A building on its own land: house, villa, bungalow. */
  showHomeGrounds(): boolean {
    return [1, 8, 9].includes(this.getSelectedPropertyType());
  }

  /** Business premises: commercial building or office. */
  showParking(): boolean {
    return [4, 5].includes(this.getSelectedPropertyType());
  }

  /** Shown only when stated: an empty road width says nothing worth a row. */
  showAccessRoadWidth(): boolean {
    return this.showLandscaped() && this.toNumber(this.details?.accessRoadWidth) > 0;
  }

  showParkingCapacity(): boolean {
    return this.showParking() && this.details?.hasParkingSpace === true
      && this.toNumber(this.details?.parkingCapacity) > 0;
  }

  showFurnishingStatus(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt) && !!this.furnishingLabelKey();
  }

  /** The translation key for the stated furnishing, or '' when none was given. */
  furnishingLabelKey(): string {
    switch (this.toNumber(this.details?.furnishingStatus)) {
      case 1: return 'form.furnishing.unfurnished';
      case 2: return 'form.furnishing.semiFurnished';
      case 3: return 'form.furnishing.fullyFurnished';
      default: return '';
    }
  }

  showAmenities(): boolean {
    const pt = this.getSelectedPropertyType();
    return pt > 0 && ![6, 7].includes(pt);
  }

  showResidentialAmenities(): boolean {
    return [1, 2, 3, 8, 9, 10, 11].includes(this.getSelectedPropertyType());
  }

  showUtilityFields(): boolean {
    return [1, 6, 7, 8, 9].includes(this.getSelectedPropertyType());
  }

  /**
   * A certificate of compliance belongs to a sale.
   *
   * It is a document the buyer takes on with the title - proof the electrical
   * work was signed off - and it transfers with ownership. A tenant never
   * receives one and cannot act on it, so a rental page has no
   * reason to carry the row. Land is excluded for the
   * same reason it always was: there is nothing built to certify.
   */
  showHasCoC(): boolean {
    const pt = this.getSelectedPropertyType();

    return !this.isRentalType() && pt > 0 && ![6, 7].includes(pt);
  }

  getLandShapeLabel(): string {
    const map: Record<number, string> = { 1: 'Regular', 2: 'Irregular', 3: 'Corner', 4: 'Cul-de-sac' };
    return map[this.details?.landShape] || 'N/A';
  }

  getZoningTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Residential', 2: 'Commercial', 3: 'Industrial', 4: 'Mixed Use', 5: 'Agricultural' };
    return map[this.details?.zoningType] || 'N/A';
  }

  getAcTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Ducted', 2: 'Split System', 3: 'Window Unit', 4: 'Multi-Split', 5: 'Portable' };
    return map[this.details?.acType] || 'N/A';
  }

  getAcInstallationTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Ceiling', 2: 'Wall', 3: 'Floor', 4: 'Cassette' };
    return map[this.details?.acInstallationType] || 'N/A';
  }

  getFlooringTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Tiles', 2: 'Hardwood', 3: 'Carpet', 4: 'Laminate', 5: 'Vinyl', 6: 'Concrete', 7: 'Marble', 8: 'Mixed' };
    return map[this.details?.flooringType] || 'N/A';
  }

  getSolarTypeLabel(): string {
    const map: Record<number, string> = { 1: 'Standard', 2: 'Battery Storage', 3: 'Off-grid', 4: 'Hybrid' };
    return map[this.details?.solarType] || 'N/A';
  }

  private checkIfAlreadyAppliedForCurrentAdvert(): void {
    if (!this.authService.loggedIn()) {
      this.hasAppliedForCurrentAdvert = false;
      this.isCheckingApplicationState = false;
      return;
    }

    const advertId = this.toNumber(this.details?.listingId);
    if (advertId <= 0) {
      this.hasAppliedForCurrentAdvert = false;
      this.isCheckingApplicationState = false;
      return;
    }

    // The saved copy first, so an application it knows about shows at once...
    const records = this.authService.getStoredRentalApplications();
    const knownFromCopy = records.some((item: any) => {
      const recordAdvertId = this.toNumber(
        item?.advert?.id
        ?? item?.Advert?.Id
        ?? item?.rentalApplication?.advertId
        ?? item?.rentalApplication?.AdvertId
        ?? item?.RentalApplication?.advertId
        ?? item?.RentalApplication?.AdvertId
      );
      return recordAdvertId > 0 && recordAdvertId === advertId;
    });
    this.hasAppliedForCurrentAdvert = knownFromCopy;

    // ...then the server, which is the only thing that knows. The copy is saved
    // at sign-in, so an invitation accepted after that was missing from it, and
    // a joint applicant was offered Apply on the advert they had already
    // applied for.
    this.isCheckingApplicationState = !knownFromCopy;

    this.rentalApplicationService.getApplicationStateForAdvert(advertId).subscribe({
      next: (response: any) => {
        // The reader may have moved on to another advert meanwhile.
        if (this.toNumber(this.details?.listingId) !== advertId) {
          return;
        }

        const state = response?.responseBody?.content;

        if (state) {
          this.hasAppliedForCurrentAdvert = !!state.hasApplied;
          this.isJointApplicant = !!state.hasApplied && !state.isPrimaryApplicant;
        }

        this.isCheckingApplicationState = false;
      },
      // Unanswered, the saved copy stands. The server refuses a second
      // application either way.
      error: () => {
        this.isCheckingApplicationState = false;
      }
    });
  }

  initSlider() {
    const sliderContainer = this.advertSlider?.nativeElement;
    if (sliderContainer && sliderContainer.children.length > 0) {
      if (this.slider) {
        this.slider.destroy();
      }
      this.slider = tns({
        container: sliderContainer,
        items: 1,
        controls: true,
        mouseDrag: true,
        loop: true,
        rewind: true,
        autoplay: true,
        autoplayButtonOutput: false,
        autoplayTimeout: 3000,
        navPosition: 'bottom',
        controlsText: [
          '<i class="mdi mdi-chevron-left "></i>',
          '<i class="mdi mdi-chevron-right"></i>',
        ],
        nav: false,
        speed: 400,
        gutter: 0,
      });
    }
  }

  ngAfterViewInit() {
    // Slider initialization moved to getAdvert to ensure data is loaded
  }

  ngOnDestroy() {
    if (this.slider) {
      this.slider.destroy();
      this.slider = null;
    }
  }
}
