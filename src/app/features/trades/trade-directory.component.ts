import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { StarRatingComponent } from '../agents/star-rating.component';
import { TradeCategoryCount, TradeSummary, TradesService } from './trades.service';

/**
 * The trades directory: masons, electricians, plumbers, tilers, painters.
 *
 * Built as the agency directory's twin on purpose. Somebody who has used one
 * should not have to learn the other: the same filter rail, the same cards,
 * the same star component, the same "filters live in the query string so a
 * search is a link you can send" rule.
 *
 * Two things are its own. The trade itself is the first filter rather than a
 * refinement, because "I need an electrician" is the whole of most people's
 * search and everything else is narrowing. And no card carries a telephone
 * number - the number is encrypted and revealed one at a time on the profile
 * page, which is a deliberate limit rather than an omission.
 */
@Component({
  selector: 'app-trade-directory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    StarRatingComponent
  ],
  templateUrl: './trade-directory.component.html',
  styleUrl: './trade-directory.component.scss'
})
export class TradeDirectoryComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);

  workers: TradeSummary[] = [];
  categories: TradeCategoryCount[] = [];
  areas: string[] = [];

  isLoading = true;
  totalRecords = 0;
  totalPages = 0;

  // ---------- the filters ----------

  query = '';
  trade: number | null = null;
  area = '';
  verifiedOnly = false;

  /** Everyone, or only the people taking work. Available is the default. */
  includeUnavailable = false;

  minimumStars: number | null = null;
  sortBy = 'rating';
  pageNo = 1;

  readonly pageSize = 12;

  readonly sorts = [
    { value: 'rating', label: 'Highest rated' },
    { value: 'experience', label: 'Most experienced' },
    { value: 'rate', label: 'Lowest rate' },
    { value: 'newest', label: 'Newest' },
    { value: 'name', label: 'Name A–Z' }
  ];

  readonly starFilters = [4.5, 4, 3];

  /** Typing shouldn't fire a request per keystroke, or fight the one before it. */
  private readonly typed = new Subject<void>();

  showFilters = false;

  ngOnInit(): void {
    this.seo.apply({
      title: 'Find a tradesperson',
      description:
        'Find masons, electricians, plumbers, tilers, painters and more on Sewili. '
        + 'Compare ratings written by people who hired them, and see who works in your area.',
      canonicalPath: '/trades/search'
    });

    this.typed.pipe(debounceTime(350), distinctUntilChanged()).subscribe(() => {
      this.pageNo = 1;
      this.push();
    });

    this.trades.categories().subscribe((categories) => (this.categories = categories));
    this.trades.areas().subscribe((areas) => (this.areas = areas));

    // The query string is the source of truth, so a pasted link, a back button
    // and a filter click all arrive at the same place through the same path.
    this.route.queryParams.subscribe((params) => {
      this.query = params['q'] ?? '';
      this.trade = params['trade'] ? Number(params['trade']) : null;
      this.area = params['area'] ?? '';
      this.verifiedOnly = params['verified'] === 'true';
      this.includeUnavailable = params['all'] === 'true';
      this.minimumStars = params['stars'] ? Number(params['stars']) : null;
      this.sortBy = params['sort'] ?? 'rating';
      this.pageNo = Number(params['page'] ?? 1) || 1;

      this.load();
    });
  }

  // ---------- loading ----------

  private load(): void {
    this.isLoading = true;

    this.trades
      .search({
        query: this.query,
        trade: this.trade,
        area: this.area,
        verifiedOnly: this.verifiedOnly,
        availableOnly: this.includeUnavailable ? false : null,
        minimumStars: this.minimumStars,
        sortBy: this.sortBy,
        pageNo: this.pageNo,
        pageSize: this.pageSize
      })
      .subscribe((result) => {
        this.workers = result.workers ?? [];
        this.totalRecords = result.totalRecords ?? 0;
        this.totalPages = result.totalPages ?? 0;
        this.isLoading = false;
      });
  }

  /** Writes the filters into the address, which triggers the reload. */
  private push(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.query || null,
        trade: this.trade || null,
        area: this.area || null,
        verified: this.verifiedOnly ? 'true' : null,
        all: this.includeUnavailable ? 'true' : null,
        stars: this.minimumStars || null,
        sort: this.sortBy === 'rating' ? null : this.sortBy,
        page: this.pageNo > 1 ? this.pageNo : null
      },
      queryParamsHandling: 'merge'
    });
  }

  // ---------- what the filters do ----------

  onQueryChanged(): void {
    this.typed.next();
  }

  setTrade(value: number | null): void {
    this.trade = this.trade === value ? null : value;
    this.pageNo = 1;
    this.push();
  }

  setArea(value: string): void {
    this.area = this.area === value ? '' : value;
    this.pageNo = 1;
    this.push();
  }

  setStars(value: number): void {
    this.minimumStars = this.minimumStars === value ? null : value;
    this.pageNo = 1;
    this.push();
  }

  toggleVerified(): void {
    this.verifiedOnly = !this.verifiedOnly;
    this.pageNo = 1;
    this.push();
  }

  toggleUnavailable(): void {
    this.includeUnavailable = !this.includeUnavailable;
    this.pageNo = 1;
    this.push();
  }

  setSort(value: string): void {
    this.sortBy = value;
    this.pageNo = 1;
    this.push();
  }

  clearFilters(): void {
    this.query = '';
    this.trade = null;
    this.area = '';
    this.verifiedOnly = false;
    this.includeUnavailable = false;
    this.minimumStars = null;
    this.sortBy = 'rating';
    this.pageNo = 1;
    this.push();
  }

  get hasFilters(): boolean {
    return !!(
      this.query ||
      this.trade ||
      this.area ||
      this.verifiedOnly ||
      this.includeUnavailable ||
      this.minimumStars
    );
  }

  /** The trades worth offering as chips: the ones with somebody in them. */
  get populatedTrades(): TradeCategoryCount[] {
    return this.categories.filter((row) => row.count > 0);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.pageNo) {
      return;
    }

    this.pageNo = page;
    this.push();

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  /**
   * Which page numbers to draw.
   *
   * A window around the current page rather than every page: a directory that
   * grows to forty pages should not put forty buttons on the screen.
   */
  get pages(): number[] {
    const width = 5;
    const half = Math.floor(width / 2);

    let start = Math.max(1, this.pageNo - half);
    const end = Math.min(this.totalPages, start + width - 1);

    start = Math.max(1, end - width + 1);

    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }

  // ---------- drawing a card ----------

  initials(name: string): string {
    return (
      String(name || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || '?'
    );
  }

  /**
   * The colour behind a card.
   *
   * A firm's own colour when they have one, so a company's people look like a
   * set - the same thing an advert card does for an estate agency. Somebody
   * independent gets a colour derived from their trade, which is steady across
   * pages and means the grid is not fourteen shades of the same blue.
   */
  brand(worker: TradeSummary): string {
    const colour = String(worker.company?.colorCode || '').trim();

    if (/^#?[0-9a-f]{6}$/i.test(colour)) {
      return colour.startsWith('#') ? colour : `#${colour}`;
    }

    return TRADE_COLOURS[worker.primaryTrade] ?? '#1d4ed8';
  }

  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }

  /**
   * The line under the star.
   *
   * The count matters as much as the average: 5.0 from one person and 5.0 from
   * forty are not the same claim, and showing only the star lets the first
   * impersonate the second.
   */
  ratingLabel(worker: TradeSummary): string {
    const count = worker.score?.totalReviewCount ?? 0;

    if (!worker.score?.stars) {
      return 'No reviews yet';
    }

    return `${worker.score.stars.toFixed(1)} · ${count} review${count === 1 ? '' : 's'}`;
  }

  /** "Colombo · Gampaha +2", or the town they are based in when they listed none. */
  whereLabel(worker: TradeSummary): string {
    if (worker.areas?.length) {
      const shown = worker.areas.slice(0, 2).join(' · ');
      const more = worker.areas.length - 2;

      return more > 0 ? `${shown} +${more}` : shown;
    }

    return worker.baseCity || '';
  }

  rateLabel(worker: TradeSummary): string {
    return worker.hourlyRate ? `Rs ${worker.hourlyRate.toLocaleString()}/hr` : 'Ask for a quote';
  }

  /** The icon for a trade, so a card is scannable without reading it. */
  icon(trade: number): string {
    return TRADE_ICONS[trade] ?? 'mdi-tools';
  }
}

/**
 * A colour per trade.
 *
 * Fixed rather than generated, so the same trade is the same colour on every
 * page and somebody learns them without being told. Chosen to stay legible
 * against white text, which is what sits on them.
 */
const TRADE_COLOURS: Record<number, string> = {
  1: '#78716c', // Mason - stone
  2: '#ca8a04', // Electrician - live wire
  3: '#0284c7', // Plumber - water
  4: '#0d9488', // Tile work
  5: '#c026d3', // Painting
  6: '#475569', // Titanium work - metal
  7: '#b45309', // Carpentry - timber
  8: '#dc2626', // Roofing
  9: '#ea580c', // Welding - sparks
  10: '#0891b2', // Air conditioning
  11: '#16a34a', // Landscaping
  12: '#2563eb', // Cleaning
  13: '#65a30d', // Pest control
  14: '#7c3aed', // Movers
  99: '#1d4ed8'
};

const TRADE_ICONS: Record<number, string> = {
  1: 'mdi-wall',
  2: 'mdi-flash',
  3: 'mdi-pipe-wrench',
  4: 'mdi-grid',
  5: 'mdi-format-paint',
  6: 'mdi-window-closed-variant',
  7: 'mdi-saw-blade',
  8: 'mdi-home-roof',
  9: 'mdi-fire',
  10: 'mdi-air-conditioner',
  11: 'mdi-flower',
  12: 'mdi-spray-bottle',
  13: 'mdi-bug',
  14: 'mdi-truck',
  99: 'mdi-tools'
};
