import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { SeoService } from '../../shared/services/seo.service';
import { map, switchMap } from 'rxjs/operators';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AgentReview, AgentsService } from '../agents/agents.service';
import { ReviewListComponent } from '../agents/review-list.component';
import { StarRatingComponent } from '../agents/star-rating.component';
import {
  PublicListing,
  PublicProfile,
  PublicProfileService,
  PublicTeamMember
} from './public-profile.service';
import { advertRoute } from '../../shared/routing/advert-link';

/** Which slice of somebody's listings the page is showing. */
type ListingFilter = 'live' | 'sale' | 'rent' | 'closed';

/** One tile in the snapshot row. */
interface SnapshotTile {
  value: string;
  label: string;
  icon: string;
}

/**
 * Somebody's public page.
 *
 * The counterpart to /user-profile, and deliberately a different page rather
 * than a public mode of it. The dashboard is the owner's own workspace - saved
 * searches, applications, renter profile, orders - and none of that has a
 * public form, so the fix for "a buyer wants to know who listed this" was never
 * going to be letting strangers in there. This is what the card on a listing
 * points at instead.
 *
 * Two pages in one, decided by one flag. Somebody who works for an agency gets
 * the agency's colours, its verified domain, the performance snapshot and the
 * colleagues. A private seller gets their name, when they joined and what they
 * have on the market - and none of the agency furniture, because inventing a
 * median sold price for somebody selling one flat is a number that says nothing
 * and looks like it says something.
 */
@Component({
  selector: 'app-public-profile',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    TranslatePipe,
    StarRatingComponent,
    ReviewListComponent
  ],
  templateUrl: './public-profile.component.html',
  styleUrl: './public-profile.component.scss'
})
export class PublicProfileComponent implements OnInit {
  /**
   * The advert's own address, for the template. The shared helper rather than
   * a copy, so this page cannot drift back to linking by row id.
   */
  readonly advertRoute = advertRoute;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly profiles = inject(PublicProfileService);
  private readonly seo = inject(SeoService);
  private readonly agents = inject(AgentsService);

  profile: PublicProfile | null = null;

  // ---------- what people said about them ----------
  //
  // Loaded separately from the profile, and after it, so the page draws as
  // soon as the profile lands. A rating is worth waiting a moment for; the
  // listings somebody came to see are not.
  reviews: AgentReview[] = [];
  reviewCount = 0;
  myStars: number | null = null;
  canReviewMe = false;
  isLoadingReviews = false;
  private reviewPage = 1;
  isLoading = true;

  /** The handle that was asked for, kept so the empty state can name it. */
  handle = '';

  activeFilter: ListingFilter = 'live';

  /**
   * How many listing cards are drawn before the "show more" button.
   *
   * Nine rather than six: the grid is three across at desktop width, and six
   * left the listings column two rows shorter than the sidebar beside it - a
   * band of empty page under the thing the visitor came to look at.
   */
  private static readonly PageSize = 9;
  visibleCount = PublicProfileComponent.PageSize;

  ngOnInit(): void {
    // Through the param stream rather than a snapshot: the colleague cards link
    // to sibling profiles on this same route, and with a snapshot the second one
    // opened redrew nothing.
    this.route.paramMap
      .pipe(
        map((params) => String(params.get('username') || '').trim()),
        switchMap((handle) => {
          this.handle = handle;
          this.isLoading = true;
          this.profile = null;
          this.activeFilter = 'live';
          this.visibleCount = PublicProfileComponent.PageSize;

          return this.profiles.getProfile(handle);
        })
      )
      .subscribe({
        next: (profile) => {
          this.isLoading = false;
          this.profile = profile;
          this.applyDefaultFilter();
          this.applyPageTitle();
          this.loadReviews();
        },
        error: () => {
          this.isLoading = false;
          this.profile = null;
        }
      });
  }

  /**
   * Open on whatever they actually have.
   *
   * Live listings is the right first tab for anybody still working, but an agent
   * whose current listings have all sold would open on an empty page and read as
   * having nothing - when the record underneath is the whole point of visiting.
   */
  private applyDefaultFilter(): void {
    if (!this.profile) {
      return;
    }

    this.activeFilter = this.profile.stats.liveListings > 0 ? 'live' : 'closed';
  }

  private applyPageTitle(): void {
    if (!this.profile) {
      // Nothing here to index: the handle does not exist.
      this.seo.noIndex('Profile not found | Sewili');
      return;
    }

    const suffix = this.profile.isAgencyMember && this.profile.agency
      ? ` - ${this.profile.agency.name}`
      : '';

    // Through the shared service, so this page gets a canonical and a share
    // card like every other one. Only what is on the page already: the
    // description a search engine gets should never be a fact the visitor
    // cannot also see.
    this.seo.apply({
      title: `${this.profile.fullName}${suffix} | Sewili`,
      description: `${this.profile.fullName}, ${this.profile.roleLabel}. `
        + `${this.profile.stats.liveListings} listings on Sewili.`,
      canonicalPath: `/profile/${this.profile.userName}`,
      image: this.profile.profileImage || undefined,
      type: 'profile'
    });
  }

  // ---------- identity ----------

  get displayRole(): string {
    if (!this.profile) {
      return '';
    }

    if (this.profile.isAgencyMember && this.profile.agency) {
      const agency = this.profile.agency.title || this.profile.agency.name;

      return agency ? `${this.profile.roleLabel} at ${agency}` : this.profile.roleLabel;
    }

    return this.profile.roleLabel;
  }

  get initials(): string {
    return this.buildInitials(this.profile?.fullName || this.handle);
  }

  buildInitials(name: string): string {
    const parts = String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (parts.length === 0) {
      return '?';
    }

    const letters = parts.length === 1
      ? parts[0].slice(0, 2)
      : parts[0][0] + parts[parts.length - 1][0];

    return letters.toUpperCase();
  }

  /**
   * The agency's colour, or the site's own blue.
   *
   * Used behind the header and on the accents. A private seller never reaches
   * here with an agency colour, so their page is always the site's.
   */
  get brandColour(): string {
    const colour = this.profile?.agency?.colorCode || '';

    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour) ? colour : '#103e7b';
  }

  /**
   * Whether the brand colour is pale enough that white text on it disappears.
   * A yellow agency exists and its name has to stay readable on its own banner.
   */
  get isBrandLight(): boolean {
    const colour = this.brandColour.replace('#', '');
    const full = colour.length === 3
      ? colour.split('').map((c) => c + c).join('')
      : colour;

    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);

    // Rec. 601 luma. Anything above two thirds needs dark text on it.
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66;
  }

  get memberSinceLabel(): string {
    return this.formatMonth(this.profile?.memberSince);
  }

  // ---------- the snapshot ----------

  /**
   * The figures across the top, for an agency member only.
   *
   * A tile is left out rather than printed as a zero or a dash. "Median sold
   * price: -" is a worse answer than not raising the question, and an agent who
   * has not closed anything yet should not have an empty scoreboard as the first
   * thing a buyer reads about them.
   *
   * Below two tiles the whole row goes. One tile stretched across the page is a
   * banner rather than a snapshot, and the only tile that always qualifies -
   * live listings - is already a chip in the header saying the same number.
   */
  get snapshot(): SnapshotTile[] {
    const tiles = this.buildSnapshot();

    return tiles.length > 1 ? tiles : [];
  }

  private buildSnapshot(): SnapshotTile[] {
    if (!this.profile || !this.profile.isAgencyMember) {
      return [];
    }

    const stats = this.profile.stats;
    const tiles: SnapshotTile[] = [];

    if (stats.medianSoldPrice !== null) {
      tiles.push({
        value: this.compactPrice(stats.medianSoldPrice),
        label: 'profilePublic.medianSoldPrice',
        icon: 'mdi mdi-tag-outline'
      });
    }

    if (stats.medianDaysAdvertised !== null) {
      tiles.push({
        value: String(stats.medianDaysAdvertised),
        label: 'profilePublic.medianDays',
        icon: 'mdi mdi-calendar-clock-outline'
      });
    }

    if (stats.sold + stats.rented > 0) {
      tiles.push({
        value: String(stats.sold + stats.rented),
        label: 'profilePublic.dealsClosed',
        icon: 'mdi mdi-handshake-outline'
      });
    }

    tiles.push({
      value: String(stats.liveListings),
      label: 'profilePublic.liveListings',
      icon: 'mdi mdi-home-city-outline'
    });

    return tiles;
  }

  // ---------- listings ----------

  /** Only the tabs that have something behind them. An empty tab is a dead end. */
  get availableFilters(): { key: ListingFilter; labelKey: string; count: number }[] {
    const listings = this.profile?.listings ?? [];

    const counts: { key: ListingFilter; labelKey: string; count: number }[] = [
      { key: 'live', labelKey: 'profilePublic.filterLive', count: listings.filter((l) => !l.closedAs).length },
      { key: 'sale', labelKey: 'profilePublic.filterSale', count: listings.filter((l) => !l.closedAs && this.isForSale(l)).length },
      { key: 'rent', labelKey: 'profilePublic.filterRent', count: listings.filter((l) => !l.closedAs && !this.isForSale(l)).length },
      { key: 'closed', labelKey: 'profilePublic.filterClosed', count: listings.filter((l) => !!l.closedAs).length }
    ];

    // For sale and For rent only earn their own tab when there is a mix. On a
    // page where every listing is a rental they say the same thing as "Live"
    // three times over.
    const live = counts[0].count;
    const mixed = counts[1].count > 0 && counts[2].count > 0;

    return counts.filter((tab) => {
      if (tab.key === 'sale' || tab.key === 'rent') {
        return mixed;
      }

      if (tab.key === 'live') {
        return live > 0;
      }

      return tab.count > 0;
    });
  }

  get filteredListings(): PublicListing[] {
    const listings = this.profile?.listings ?? [];

    switch (this.activeFilter) {
      case 'closed':
        return listings.filter((listing) => !!listing.closedAs);
      case 'sale':
        return listings.filter((listing) => !listing.closedAs && this.isForSale(listing));
      case 'rent':
        return listings.filter((listing) => !listing.closedAs && !this.isForSale(listing));
      default:
        return listings.filter((listing) => !listing.closedAs);
    }
  }

  get visibleListings(): PublicListing[] {
    return this.filteredListings.slice(0, this.visibleCount);
  }

  get hasMoreListings(): boolean {
    return this.filteredListings.length > this.visibleCount;
  }

  /**
   * The server caps how many cards it sends, and the snapshot above counts
   * everything - so a busy agent's tab count and their headline figure do not
   * match. Said out loud rather than left to look like a bug.
   */
  get isTruncated(): boolean {
    return !!this.profile && this.profile.listings.length < this.profile.stats.totalListed;
  }

  setFilter(filter: ListingFilter): void {
    this.activeFilter = filter;
    this.visibleCount = PublicProfileComponent.PageSize;
  }

  showMore(): void {
    this.visibleCount += PublicProfileComponent.PageSize;
  }

  isForSale(listing: PublicListing): boolean {
    return /sell/i.test(listing.advertType);
  }

  /**
   * The price on a card. Rentals carry the period, because 45,000 a month and
   * 45,000 outright are the same number saying two very different things.
   */
  priceLabel(listing: PublicListing): string {
    if (!listing.price || listing.price <= 0) {
      return 'profilePublic.priceOnRequest';
    }

    const min = this.formatPrice(listing.price);
    const range = listing.maxPrice && listing.maxPrice > listing.price
      ? `${min} - ${this.formatPrice(listing.maxPrice)}`
      : min;

    return this.isForSale(listing) ? range : `${range} /mo`;
  }

  /** True when priceLabel returned a translation key rather than a number. */
  isPriceOnRequest(listing: PublicListing): boolean {
    return !listing.price || listing.price <= 0;
  }

  statusLabel(listing: PublicListing): string {
    if (listing.closedAs) {
      return listing.closedAs;
    }

    return this.isForSale(listing) ? 'For sale' : 'For rent';
  }

  listingLocation(listing: PublicListing): string {
    return [listing.suburb, listing.stateOrProvince].filter(Boolean).join(', ');
  }

  /** "House", "ApartmentUnit" -> "Apartment Unit". The enum name, made readable. */
  spaced(value: string): string {
    return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  // ---------- team ----------

  get principals(): PublicTeamMember[] {
    return (this.profile?.team ?? []).filter((member) => member.isPrincipal);
  }

  teamRole(member: PublicTeamMember): string {
    if (member.job) {
      return member.job;
    }

    return member.isPrincipal ? 'Principal' : 'Agent';
  }

  // ---------- formatting ----------

  /**
   * "1 live listing", not "1 live listings".
   *
   * The dictionary is a flat map of keys with no plural rules in it, so the
   * choice is made here and there are two keys. Enough for the languages on the
   * site: only the count of one takes a different word in any of them.
   */
  liveCountKey(count: number): string {
    return count === 1 ? 'profilePublic.liveCountOne' : 'profilePublic.liveCount';
  }

  daysKey(count: number): string {
    return count === 1 ? 'profilePublic.daysOnMarketOne' : 'profilePublic.daysOnMarket';
  }

  formatPrice(value: number): string {
    return `LKR ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(value)}`;
  }

  /**
   * A headline figure, shortened. 8,300,000 as a wall of digits in a tile is
   * read as a length rather than a number.
   */
  compactPrice(value: number): string {
    if (value >= 1_000_000) {
      return `LKR ${this.trimZero(value / 1_000_000)}M`;
    }

    if (value >= 1_000) {
      return `LKR ${this.trimZero(value / 1_000)}K`;
    }

    return this.formatPrice(value);
  }

  private trimZero(value: number): string {
    return value.toFixed(1).replace(/\.0$/, '');
  }

  formatMonth(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }

  formatDay(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ---------- images ----------

  /**
   * The same picture at the size this page draws it.
   *
   * Both platform image URLs carry the size as a segment after their base, and
   * the media API falls back to the original when a derived size is missing - so
   * this is always a working URL and only ever a smaller one. Anything else is
   * handed back untouched.
   */
  /**
   * Their reviews, when they work for an agency.
   *
   * Skipped for a private seller. They are not offering a service to be rated,
   * and the endpoint would refuse a review of them anyway - asking for a list
   * that is always empty is a request made to draw nothing.
   */
  private loadReviews(): void {
    this.reviews = [];
    this.reviewCount = 0;
    this.myStars = null;
    this.canReviewMe = false;
    this.reviewPage = 1;

    if (!this.profile?.isAgencyMember || !this.handle) {
      return;
    }

    this.agents.staffReviews(this.handle, 1).subscribe((page) => {
      if (!page) {
        return;
      }

      this.reviews = page.reviews ?? [];
      this.reviewCount = page.totalRecords ?? 0;
      this.canReviewMe = page.eligibility?.canReview === true;

      // The server's figure, computed over every review. Averaging what this
      // page received would print the mean of twenty beside "25 reviews".
      this.myStars = page.stars ?? null;
    });
  }

  loadMoreReviews(): void {
    if (this.isLoadingReviews || !this.handle) {
      return;
    }

    this.isLoadingReviews = true;

    this.agents.staffReviews(this.handle, this.reviewPage + 1).subscribe((page) => {
      if (page?.reviews?.length) {
        this.reviews = [...this.reviews, ...page.reviews];
        this.reviewPage = page.pageNo;
      } else {
        // Nothing came back, so stop offering. Leaving the button up after an
        // empty page invites somebody to press it forever.
        this.reviewCount = this.reviews.length;
      }

      this.isLoadingReviews = false;
    });
  }

  get hasMoreReviews(): boolean {
    return this.reviews.length > 0 && this.reviews.length < this.reviewCount;
  }

  /**
   * Sends them to the form, which lives under the agency this person works
   * for - a review of an agent is read on the agency's page too, and giving it
   * two addresses would give it two places to be wrong.
   */
  writeReview(): void {
    const code = this.profile?.agency?.agentCode;

    if (!code) {
      return;
    }

    this.router.navigate(['/agents', code, 'review', this.handle]);
  }

  sized(url: string, variant: 'thumb' | 'cover'): string {
    const value = String(url || '').trim();

    if (!value) {
      return '';
    }

    const match = /^(https?:\/\/[^/]+(?:\/i\/|\/media-api\/Images\/))(.*)$/i.exec(value);

    if (!match) {
      return value;
    }

    return /^(thumb|cover)\//i.test(match[2]) ? value : `${match[1]}${variant}/${match[2]}`;
  }

  /** Hides a broken image so the initials or the colour underneath show through. */
  onImageError(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }

  // ---------- actions ----------

  /**
   * Puts the address on the clipboard.
   *
   * Sharing rather than contacting: this page holds no email address and no
   * telephone number by design, and the way to reach somebody is the listing
   * they posted, where the reveal is a deliberate act on their side too.
   */
  shareCopied = false;

  copyLink(): void {
    const url = typeof window !== 'undefined' ? window.location.href : '';

    if (!url || !navigator?.clipboard) {
      return;
    }

    navigator.clipboard.writeText(url).then(() => {
      this.shareCopied = true;
      setTimeout(() => (this.shareCopied = false), 2000);
    }).catch(() => {
      this.shareCopied = false;
    });
  }

  goToListings(): void {
    this.router.navigate(['/advert', 'explore']);
  }

  trackByListingId = (_: number, listing: PublicListing) => listing.id;
  trackByUserName = (_: number, member: PublicTeamMember) => member.userName;
}
