import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import {
  AgentListing,
  AgentListingCounts,
  AgentProfile,
  AgentReview,
  AgentStaff,
  AgentsService
} from './agents.service';
import { ReviewListComponent } from './review-list.component';
import { StarRatingComponent } from './star-rating.component';
import { advertRoute } from '../../shared/routing/advert-link';

/** Which part of the page is showing. */
type DetailTab = 'team' | 'reviews' | 'listings';

/** Which slice of the agency's listings the tab is showing. */
type ListingFilter = 'live' | 'sale' | 'rent' | 'closed';

/**
 * An agency's page.
 *
 * Three things, in the order somebody deciding who to list with wants them:
 * who the firm is, how it is rated and by whom, and the people who actually
 * work there.
 *
 * The rating is shown as its two halves as well as its total. Half the score
 * is what people said about the firm and half is what people said about its
 * agents, and a single number cannot be argued with - an agency rated well as
 * a business and poorly through its people deserves to see which is which, and
 * so does the person reading it.
 */
@Component({
  selector: 'app-agent-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    StarRatingComponent,
    ReviewListComponent
  ],
  templateUrl: './agent-detail.component.html',
  styleUrl: './agent-detail.component.scss'
})
export class AgentDetailComponent implements OnInit {
  /**
   * The advert's own address, for the template. The shared helper rather than
   * a copy, so this page cannot drift back to linking by row id.
   */
  readonly advertRoute = advertRoute;
  private readonly agents = inject(AgentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  private readonly toast = inject(ToastrService);

  profile: AgentProfile | null = null;
  isLoading = true;

  /** The code that was asked for, kept so the empty state can name it. */
  code = '';

  tab: DetailTab = 'reviews';

  reviews: AgentReview[] = [];
  reviewPage = 1;
  reviewTotalPages = 0;
  isLoadingReviews = false;

  // ---------- what the agency has on the market ----------
  //
  // Loaded when the tab is first opened rather than with the page. Most
  // visitors come for the rating, and fetching a page of listings nobody looks
  // at is a slower page for everybody to save a click for some.
  listings: AgentListing[] = [];
  listingCounts: AgentListingCounts | null = null;
  listingFilter: ListingFilter = 'live';
  listingPage = 1;
  listingTotal = 0;
  isLoadingListings = false;
  private listingsLoaded = false;

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.code = params.get('agentCode') ?? '';
      this.load();
    });
  }

  private load(): void {
    this.isLoading = true;

    this.listings = [];
    this.listingCounts = null;
    this.listingFilter = 'live';
    this.listingPage = 1;
    this.listingTotal = 0;
    this.listingsLoaded = false;

    this.agents.detail(this.code).subscribe((profile) => {
      this.profile = profile;
      this.reviews = profile?.reviews ?? [];
      this.reviewPage = 1;
      this.isLoading = false;

      if (!profile) {
        this.seo.noIndex('Agency not found');

        return;
      }

      const agency = profile.agency;
      const stars = agency.score?.stars;

      this.seo.apply({
        title: agency.name,
        description:
          agency.description?.slice(0, 160)
          || `${agency.name} on Sewili — ${agency.liveListings} listings, `
             + `${agency.employeeCount} agents${stars ? `, rated ${stars.toFixed(1)} out of 5` : ''}.`,
        canonicalPath: `/agents/${agency.agentCode}`,
        image: agency.coverImage || agency.logoImage || undefined
      });

      this.applyStructuredData();

      // Reviews are the reason most people open this page, so it opens on
      // them. An agency with none is a page that would open on an empty
      // panel, so that one opens on the team instead.
      this.tab = (agency.score?.totalReviewCount ?? 0) > 0 ? 'reviews' : 'team';
    });
  }

  /**
   * The rating, as search engines read it.
   *
   * Only when there is one. A structured-data block claiming an aggregate
   * rating with no reviews behind it is a claim about nothing, and the kind of
   * thing that gets a site's rich results turned off.
   */
  private applyStructuredData(): void {
    const agency = this.profile?.agency;

    if (!agency) {
      return;
    }

    const data: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'RealEstateAgent',
      name: agency.name,
      description: agency.description || agency.title || undefined,
      image: agency.logoImage || agency.coverImage || undefined,
      areaServed: agency.areas?.length ? agency.areas : undefined
    };

    if (agency.score?.stars && agency.score.totalReviewCount > 0) {
      data['aggregateRating'] = {
        '@type': 'AggregateRating',
        ratingValue: agency.score.stars,
        reviewCount: agency.score.totalReviewCount,
        bestRating: 5,
        worstRating: 1
      };
    }

    this.seo.setStructuredData(data);
  }

  // ---------- listings ----------

  /**
   * Switches tab, fetching the listings the first time this one is opened.
   *
   * Only the first time: coming back to a tab should show what was there, not
   * throw it away and make somebody wait for the same answer again.
   */
  showTab(tab: DetailTab): void {
    this.tab = tab;

    if (tab === 'listings' && !this.listingsLoaded) {
      this.loadListings();
    }
  }

  setListingFilter(filter: ListingFilter): void {
    if (this.listingFilter === filter) {
      return;
    }

    this.listingFilter = filter;
    this.listingPage = 1;
    this.listings = [];
    this.loadListings();
  }

  private loadListings(append = false): void {
    if (this.isLoadingListings) {
      return;
    }

    this.isLoadingListings = true;

    this.agents
      .listings(this.code, this.listingFilter, append ? this.listingPage + 1 : 1)
      .subscribe((page) => {
        this.isLoadingListings = false;
        this.listingsLoaded = true;

        if (!page) {
          return;
        }

        this.listings = append ? [...this.listings, ...(page.listings ?? [])] : (page.listings ?? []);
        this.listingPage = page.pageNo || 1;
        this.listingTotal = page.totalRecords ?? 0;

        // The counts cover everything and do not move with the filter, so the
        // tabs keep their numbers while somebody moves between them.
        this.listingCounts = page.counts ?? this.listingCounts;
      });
  }

  loadMoreListings(): void {
    this.loadListings(true);
  }

  get hasMoreListings(): boolean {
    return this.listings.length > 0 && this.listings.length < this.listingTotal;
  }

  /**
   * The filter buttons, and only the ones with something behind them.
   *
   * An empty tab is a dead end dressed as a choice - and an agency that only
   * rents should not be offered a "for sale" filter that returns nothing.
   */
  get listingFilters(): { key: ListingFilter; label: string; count: number }[] {
    const counts = this.listingCounts;

    if (!counts) {
      return [];
    }

    return [
      { key: 'live' as ListingFilter, label: 'Available', count: counts.live },
      { key: 'sale' as ListingFilter, label: 'For sale', count: counts.forSale },
      { key: 'rent' as ListingFilter, label: 'For rent', count: counts.forRent },
      { key: 'closed' as ListingFilter, label: 'Sold & rented', count: counts.closed }
    ].filter((tab) => tab.count > 0);
  }

  /**
   * The price, or a range when the advert carries one.
   *
   * Zero is a missing figure, not a property going for nothing - the card says
   * "price on request" rather than printing a number nobody meant.
   */
  priceLabel(listing: AgentListing): string {
    if (!listing.price || listing.price <= 0) {
      return 'Price on request';
    }

    const format = (value: number) =>
      value.toLocaleString(undefined, { maximumFractionDigits: 0 });

    const price = `Rs ${format(listing.price)}`;

    return listing.maxPrice && listing.maxPrice > listing.price
      ? `${price} – ${format(listing.maxPrice)}`
      : price;
  }

  listingLocation(listing: AgentListing): string {
    return [listing.suburb, listing.stateOrProvince]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(', ');
  }

  /** "SellPrivate" reads as a database value; "Sell Private" reads as English. */
  spaced(value: string): string {
    return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  statusLabel(listing: AgentListing): string {
    if (listing.closedAs) {
      return listing.closedAs;
    }

    return listing.advertType?.startsWith('Rental') ? 'For rent' : 'For sale';
  }

  trackByListing = (_: number, listing: AgentListing) => listing.advertCode || listing.id;

  // ---------- reviews ----------

  loadMoreReviews(): void {
    if (this.isLoadingReviews || !this.profile) {
      return;
    }

    this.isLoadingReviews = true;

    this.agents.reviews(this.code, this.reviewPage + 1).subscribe((page) => {
      if (page?.reviews?.length) {
        this.reviews = [...this.reviews, ...page.reviews];
        this.reviewPage = page.pageNo;
        this.reviewTotalPages = page.totalPages;
      } else {
        // Nothing came back, so stop offering. Leaving the button up after an
        // empty page invites somebody to press it forever.
        this.reviewTotalPages = this.reviewPage;
      }

      this.isLoadingReviews = false;
    });
  }

  get hasMoreReviews(): boolean {
    const total = this.profile?.agency?.score?.totalReviewCount ?? 0;

    return this.reviews.length > 0 && this.reviews.length < total;
  }

  /** Opens the form, which is a page rather than a modal so it can be linked to. */
  writeReview(): void {
    this.router.navigate(['/agents', this.code, 'review']);
  }

  reviewStaff(member: AgentStaff): void {
    this.router.navigate(['/agents', this.code, 'review', member.userName]);
  }

  editReview(review: AgentReview): void {
    if (review.aboutUserName) {
      this.router.navigate(['/agents', this.code, 'review', review.aboutUserName]);

      return;
    }

    this.router.navigate(['/agents', this.code, 'review']);
  }

  withdrawReview(review: AgentReview): void {
    if (typeof window !== 'undefined' && !window.confirm('Withdraw your review?')) {
      return;
    }

    this.agents.withdraw(review.id).subscribe((done) => {
      if (!done) {
        this.toast.error('Could not withdraw that review');

        return;
      }

      this.toast.success('Review withdrawn');

      // Reloaded rather than spliced out of the list: withdrawing a review
      // moves the score, and a page still showing the old average under a
      // list that no longer contains the review is worse than a short wait.
      this.load();
    });
  }

  /**
   * Why the write button is not there.
   *
   * Said plainly rather than by a missing button. Somebody who works for an
   * agency will look for the button, and "agencies cannot review agencies" is
   * a rule they can understand - an absence is just a broken page.
   */
  get blockedReason(): string {
    const eligibility = this.profile?.eligibility;

    if (!eligibility || eligibility.canReview) {
      return '';
    }

    switch (eligibility.reason) {
      case 'signedOut':
        return 'Sign in to write a review.';
      case 'agencyStaff':
        return 'Agency staff cannot review agencies or their agents.';
      case 'self':
        return 'You cannot review yourself.';
      default:
        return '';
    }
  }

  get canReview(): boolean {
    return this.profile?.eligibility?.canReview === true;
  }

  get hasOwnReview(): boolean {
    return !!this.profile?.eligibility?.existingReviewId;
  }

  get isSignedOut(): boolean {
    return this.profile?.eligibility?.reason === 'signedOut';
  }

  // ---------- drawing ----------

  initials(name: string): string {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
  }

  get brand(): string {
    const colour = String(this.profile?.agency?.colorCode || '').trim();

    return /^#?[0-9a-f]{6}$/i.test(colour)
      ? (colour.startsWith('#') ? colour : `#${colour}`)
      : '#1d4ed8';
  }

  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }

  /** A half of the score as a percentage, for the bar behind it. */
  percent(stars: number | null | undefined): number {
    return stars ? Math.round((stars / 5) * 100) : 0;
  }
}
