import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { tns } from 'tiny-slider/src/tiny-slider';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { PropertyService } from '../property.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HasRoleDirective } from '../../../shared/common/directives/has.role.directive';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { HasFeatureDirective } from '../../../shared/directives/has-feature.directive';
import { FeatureLockedComponent } from '../../../shared/widgets/feature-locked/feature-locked.component';
import { FEATURE } from '../../../shared/services/permissions.service';
import { advertRoute } from '../../../shared/routing/advert-link';

interface TimelineItem {
  id: number;
  /** An i18n key under property.events, or '' when the row's own words are all there is. */
  titleKey: string;
  title: string;
  description: string;
  dateLabel: string;
  monthLabel: string;
  priceLabel: string | null;

  /** Rented, Sold or anything else - decides whether the row closed a deal. */
  eventName: string;
  agentName?: string | null;
  agencyName?: string | null;
}

interface AdvertPostedUserSummary {
  fullName: string;
  userName: string;
  profileImage: string;
  userCode: string;
}

interface AdvertAgentSummary {
  name: string;
  title: string;
}

@Component({
  selector: 'app-property-detail',
  standalone: true,
  imports: [...SHARED_IMPORTS, NavbarFullComponent, CommonModule, RouterLink, HasRoleDirective, TranslatePipe,
    HasFeatureDirective, FeatureLockedComponent],
  templateUrl: './property-detail.component.html',
  styleUrl: './property-detail.component.scss',
})
export class PropertyDetailComponent {
  /**
   * The advert's own address, for the template. The shared helper rather than
   * a copy, so this page cannot drift back to linking by row id.
   */
  readonly advertRoute = advertRoute;
  /** So the template can name features without repeating the codes. */
  readonly FEATURE = FEATURE;

  @ViewChild('propertySlider', { static: false }) propertySlider?: ElementRef<HTMLElement>;
  slider: any;
  property: any;
  details: any;
  galleryImages: string[] = [];
  timeline: TimelineItem[] = [];
  mapEmbedUrl: SafeResourceUrl | null = null;
  readonly fallbackImages = [
    '/assets/images/property/single/1.jpg',
    '/assets/images/property/single/2.jpg',
    '/assets/images/property/single/3.jpg',
  ];

  constructor(
    private route: ActivatedRoute,
    private propertyService: PropertyService,
    private sanitizer: DomSanitizer
  ) { }

  ngOnInit() {
    this.route.params.subscribe((params) => {
      this.property = null; // Clear previous data
      const id = params['id'];
      if (id) {
        this.getProperty(id);
      }
    });
  }

  getProperty(id: string) {
    this.propertyService.getPropertyById(id).subscribe({
      next: (data) => {
        this.property = data.responseBody.content;
        this.hydratePropertyDetails();
        setTimeout(() => {
          this.initSlider();
        }, 0);
      },
      error: (err) => {
        console.error('Error fetching property:', err);
      },
    });
  }

  initSlider() {
    const sliderContainer = this.propertySlider?.nativeElement;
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
    // Slider initialization moved to getProperty to ensure data is loaded
  }

  ngOnDestroy(): void {
    if (this.slider) {
      this.slider.destroy();
      this.slider = null;
    }
  }

  private hydratePropertyDetails(): void {
    const p = this.property || {};
    const address = p.address || {};
    const propertyCreator = this.mapAdvertPostedUser(p.creator || p.createdByUser || p.createdUser);

    this.galleryImages = this.resolveImageList(p);
    this.timeline = this.buildTimeline(p.propertyHistory || p.PropertyHistory || []);

    this.details = {
      id: this.toNumber(p.id),
      name: this.pick(p.name, 'Property Listing'),
      description: this.pick(p.description, 'No description provided yet.'),
      value: this.toNumber(this.pick(p.value, 0)),
      squareFeet: this.toNumber(p.squareFeet),
      squareMeter: this.toNumber(p.squareMeter),
      bedRooms: this.toNumber(p.bedRooms),
      bathRooms: this.toNumber(p.bathRooms),
      type: this.pick(p.type, 'Property'),
      propertyType: this.toNumber(p.propertyType),
      isActive: Boolean(p.isActive),
      createdOn: p.createdOn,
      updatedOn: p.updatedOn,
      addressText: this.resolveAddressText(address),
      phone: this.pick(address.phone, 'Not available'),
      country: this.pick(address.country, ''),
      timelineCount: this.timeline.length,
      creator: propertyCreator,
      activeAdvert: this.mapActiveAdvert(p.activeAdvert || p.ActiveAdvert, propertyCreator),
    };

    this.mapEmbedUrl = this.buildMapEmbedUrl(address);
  }

  private resolveImageList(property: any): string[] {
    const files = Array.isArray(property?.files) ? property.files : [];
    const fromFiles = files
      .map((f: any) => this.pick(f?.absolutePath, f?.relativeUrl, f?.url, null))
      .filter((url: string | null) => !!url) as string[];

    if (fromFiles.length > 0) {
      return fromFiles;
    }

    const cover = this.pick(property?.coverImage, property?.image, null);
    if (cover) {
      return [cover];
    }

    return [...this.fallbackImages];
  }

  private buildTimeline(rawHistory: any[]): TimelineItem[] {
    if (!Array.isArray(rawHistory) || rawHistory.length === 0) {
      const fallbackValue = this.toNumber(this.pick(this.property?.value, 0));
      return [
        {
          id: 0,
          titleKey: 'property.events.enteredTheMarket',
          eventName: 'EnteredTheMarket',
          title: 'Property Listed',
          description: 'This property listing is now visible to buyers and renters.',
          dateLabel: this.formatDateLabel(this.property?.createdOn),
          monthLabel: this.formatYearMonth(this.property?.createdOn),
          priceLabel: fallbackValue > 0 ? this.formatCurrency(fallbackValue) : null,
        }
      ];
    }

    return rawHistory
      .map((item: any) => {
        const eventDate = item?.eventDate || item?.createdOn;
        const price = this.toNumber(item?.price);
        const sortTimestamp = this.toSortTimestamp(eventDate);
        const eventName = this.toEventName(item?.propertyEventType);
        return {
          id: this.toNumber(item?.id),
          titleKey: eventName ? `property.events.${eventName.charAt(0).toLowerCase()}${eventName.slice(1)}` : '',
          eventName,
          title: this.pick(item?.description, 'Property update'),
          description: this.pick(item?.description, 'Timeline update for this property.'),
          dateLabel: this.formatDateLabel(eventDate),
          monthLabel: this.pick(item?.yearAndMonth, item?.YearAndMonth, this.formatYearMonth(eventDate)),
          priceLabel: price > 0 ? this.formatCurrency(price) : null,
          agentName: this.pick(item?.agentName, item?.AgentName, null),
          agencyName: this.pick(item?.agencyName, item?.AgencyName, null),
          sortTimestamp,
        };
      })
      .sort((a: any, b: any) => b.sortTimestamp - a.sortTimestamp)
      .map(({ sortTimestamp, ...item }: any) => item as TimelineItem);
  }

  /**
   * The event's name as PropertyEventType has it on the server. Arrives as
   * the name or the number depending on the serializer; both map to the same
   * word. The old map here numbered them differently from the server, so a
   * letting read "Price Updated" and a sale "Status Updated".
   */
  private toEventName(eventType: unknown): string {
    const names = ['', 'EnteredTheMarket', 'Rented', 'Sold', 'ListedForRent', 'ListedForSale'];
    const numeric = Number(eventType);

    if (Number.isInteger(numeric) && numeric > 0 && numeric < names.length) {
      return names[numeric];
    }

    const text = String(eventType ?? '').trim();
    return names.includes(text) ? text : '';
  }

  /** The newest letting or sale, when the property is off the market because of one. */
  get lastDeal(): TimelineItem | null {
    return this.timeline.find((item) => item.eventName === 'Rented' || item.eventName === 'Sold') ?? null;
  }

  private buildMapEmbedUrl(address: any): SafeResourceUrl | null {
    const lat = String(address?.lat ?? '').trim();
    const lng = String(address?.long ?? '').trim();
    if (lat && lng) {
      return this.sanitizer.bypassSecurityTrustResourceUrl(
        `https://maps.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}&z=15&output=embed`
      );
    }

    const text = this.resolveAddressText(address);
    if (text) {
      return this.sanitizer.bypassSecurityTrustResourceUrl(
        `https://maps.google.com/maps?q=${encodeURIComponent(text)}&z=15&output=embed`
      );
    }

    return null;
  }

  private resolveAddressText(address: any): string {
    const unit = this.toText(this.pick(address?.unit, address?.unitNo));
    const street = this.toText(this.pick(address?.street));
    const city = this.toText(this.pick(address?.cityName, address?.city));
    const state = this.toText(this.pick(address?.stateOrProvince));
    const country = this.toText(this.pick(address?.country));
    const postal = this.toText(this.pick(address?.postalCode));

    const base = `${unit ? `${unit} ` : ''}${street}${street && city ? ', ' : ''}${city}${city && state ? ', ' : ''}${state}${state && country ? ', ' : ''}${country}${postal ? ` ${postal}` : ''}`.trim();
    return base || 'Address not available';
  }

  /**
   * Every price on the platform is stored in rupees, and the search cards say
   * LKR. This used to guess from the address's country - "$" whenever it was
   * blank - and the timeline is built before the details it read, so a rent
   * of 155,000 rupees showed as "$ 155,000".
   */
  getCurrencySymbol(): string {
    return 'LKR';
  }

  formatCurrency(value: number): string {
    return `${this.getCurrencySymbol()} ${Math.round(value).toLocaleString('en-US')}`;
  }

  formatDateLabel(value: unknown): string {
    const date = new Date(String(value ?? ''));
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }
    return date.toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    });
  }

  formatYearMonth(value: unknown): string {
    const date = new Date(String(value ?? ''));
    if (Number.isNaN(date.getTime())) {
      return 'N/A';
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  getStatusLabel(): string {
    return this.details?.isActive ? 'Active Listing' : 'Inactive Listing';
  }

  hasActiveAdvert(): boolean {
    const advert = this.details?.activeAdvert;
    if (!advert) {
      return false;
    }

    return true;
  }

  getActiveAdvertPriceText(): string {
    const advert = this.details?.activeAdvert;
    if (!advert) {
      return 'Out of Market';
    }

    const primary = this.toNumber(this.pick(advert.price, advert.minimumPrice, advert.minimumValue));
    const maximum = this.toNumber(this.pick(advert.maximumPrice, advert.maximumValue));

    if (primary <= 0) {
      return 'Contact for Price';
    }

    if (maximum > primary) {
      return `${this.formatCurrency(primary)} - ${this.formatCurrency(maximum)}`;
    }

    return this.formatCurrency(primary);
  }

  getActiveAdvertTypeLabel(): string {
    const advertType = this.toNumber(this.details?.activeAdvert?.advertType);
    const labels: Record<number, string> = {
      1: 'For Rent',
      2: 'Sell Auction',
      3: 'For Sale',
      4: 'Rental Auction',
    };

    if (labels[advertType]) {
      return labels[advertType];
    }

    return this.hasActiveAdvert() ? 'Live Listing' : 'Out of Market';
  }

  getActiveAdvertTitle(): string {
    return this.pick(this.details?.activeAdvert?.title, this.details?.name, 'Property Listing');
  }

  getActiveAdvertImage(): string | null {
    return this.pick(this.details?.activeAdvert?.coverImage, null);
  }

  getTimelineAgentName(): string {
    return this.pick(
      this.details?.activeAdvert?.postedUser?.fullName,
      this.details?.activeAdvert?.creator?.fullName,
      this.details?.creator?.fullName,
      this.details?.activeAdvert?.sellerName,
      this.details?.activeAdvert?.ownerName,
      'Advert Owner'
    );
  }

  getTimelineAgentRole(): string {
    return this.pick(
      this.details?.activeAdvert?.agent?.title,
      this.details?.activeAdvert?.agent?.name,
      'Listing Agent',
      'Sales Consultant'
    );
  }

  getTimelineAgencyLabel(): string {
    return this.pick(
      this.details?.activeAdvert?.agent?.name,
      this.details?.activeAdvert?.agent?.title,
      this.details?.creator?.userName,
      'Listing Agency'
    );
  }

  getTimelineAgentAvatar(): string | null {
    return this.pick(
      this.details?.activeAdvert?.postedUser?.profileImage,
      this.details?.activeAdvert?.creator?.profileImage,
      this.details?.creator?.profileImage,
      this.details?.activeAdvert?.sellerImage,
      null
    );
  }

  hasTimelineAgentCard(): boolean {
    return Boolean(this.getTimelineAgentName() || this.getTimelineAgencyLabel() || this.getTimelineAgentAvatar());
  }

  private mapActiveAdvert(raw: any, propertyCreator?: AdvertPostedUserSummary): any {
    if (!raw) {
      return null;
    }

    const creator = this.mapAdvertPostedUser(raw.creator || raw.createdByUser || raw.createdUser);
    const postedUser = this.mapAdvertPostedUser(raw.postedUser || raw.postedByUser || raw.user);

    return {
      id: this.toNumber(raw.id),
      title: this.pick(raw.title, raw.name, null),
      advertType: this.toNumber(raw.advertType),
      price: this.toNumber(raw.price),
      minimumPrice: this.toNumber(this.pick(raw.minimumPrice, raw.minimumValue)),
      maximumPrice: this.toNumber(this.pick(raw.maximumPrice, raw.maximumValue)),
      isActive: raw.isActive,
      coverImage: this.pick(raw.coverImage, raw.image, null),
      sellerName: this.pick(raw.sellerName, raw.ownerName, null),
      sellerImage: this.pick(raw.sellerImage, raw.ownerImage, null),
      postedUser: this.resolvePrimaryUser(postedUser, creator, propertyCreator),
      creator,
      agent: this.mapAdvertAgent(raw.agent || raw.agency),
    };
  }

  private mapAdvertPostedUser(raw: any): AdvertPostedUserSummary {
    const firstName = String(raw?.firstName ?? '').trim();
    const lastName = String(raw?.lastName ?? '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim()
      || String(raw?.fullName ?? '').trim()
      || String(raw?.userName ?? raw?.username ?? '').trim();

    return {
      fullName,
      userName: String(raw?.userName ?? raw?.username ?? '').trim(),
      profileImage: String(raw?.profileImageRelative ?? raw?.profileImage ?? '').trim(),
      userCode: String(raw?.userCode ?? '').trim(),
    };
  }

  private resolvePrimaryUser(...candidates: Array<AdvertPostedUserSummary | null | undefined>): AdvertPostedUserSummary {
    for (const user of candidates) {
      if (!user) {
        continue;
      }

      if (user.fullName || user.userName || user.profileImage || user.userCode) {
        return user;
      }
    }

    return {
      fullName: '',
      userName: '',
      profileImage: '',
      userCode: '',
    };
  }

  private mapAdvertAgent(raw: any): AdvertAgentSummary {
    return {
      name: String(raw?.name ?? '').trim(),
      title: String(raw?.title ?? '').trim(),
    };
  }

  private pick(...values: any[]): any {
    for (const value of values) {
      if (value !== null && value !== undefined && value !== '') {
        return value;
      }
    }
    return null;
  }

  private toNumber(value: unknown): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private toText(value: unknown): string {
    return String(value ?? '').trim();
  }

  private toSortTimestamp(value: unknown): number {
    const date = new Date(String(value ?? ''));
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  }
}
