import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { AgentSummary, AgentsService } from './agents.service';
import { StarRatingComponent } from './star-rating.component';

/**
 * The agency directory.
 *
 * Agencies only. Every seller on the platform has an Agent row behind them -
 * that is how listings hang off an owner - so the table holds private
 * homeowners too, and a directory that listed them beside real firms would be
 * misleading to a buyer and unfair to the homeowner, who never asked to be
 * advertised as a business. The server draws that line; this page just shows
 * what it returns.
 *
 * The filters are the advanced search: name, area, verified domain and a
 * minimum rating. They live in the query string so a filtered directory is a
 * link somebody can send - and so the back button returns to the search that
 * was run rather than to an empty one.
 */
@Component({
  selector: 'app-agent-directory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    StarRatingComponent
  ],
  templateUrl: './agent-directory.component.html',
  styleUrl: './agent-directory.component.scss'
})
export class AgentDirectoryComponent implements OnInit {
  private readonly agents = inject(AgentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);

  agencies: AgentSummary[] = [];
  areas: string[] = [];

  isLoading = true;
  totalRecords = 0;
  totalPages = 0;

  // ---------- the filters ----------

  query = '';
  area = '';
  verifiedOnly = false;
  minimumStars: number | null = null;
  sortBy = 'rating';
  pageNo = 1;

  readonly pageSize = 12;

  readonly sorts = [
    { value: 'rating', label: 'Highest rated' },
    { value: 'listings', label: 'Most listings' },
    { value: 'newest', label: 'Newest' },
    { value: 'name', label: 'Name A–Z' }
  ];

  readonly starFilters = [4.5, 4, 3];

  /** Typing shouldn't fire a request per keystroke, or fight the one before it. */
  private readonly typed = new Subject<void>();

  showFilters = false;

  ngOnInit(): void {
    this.seo.apply({
      title: 'Real estate agencies',
      description:
        'Browse real estate agencies on Sewili. Compare ratings written by people who dealt with them, '
        + 'see how many properties each has on the market, and find the areas they work in.',
      canonicalPath: '/agents'
    });

    this.typed.pipe(debounceTime(350), distinctUntilChanged()).subscribe(() => {
      this.pageNo = 1;
      this.push();
    });

    this.agents.areas().subscribe((areas) => (this.areas = areas));

    // The query string is the source of truth, so a pasted link, a back button
    // and a filter click all arrive at the same place through the same path.
    this.route.queryParams.subscribe((params) => {
      this.query = params['q'] ?? '';
      this.area = params['area'] ?? '';
      this.verifiedOnly = params['verified'] === 'true';
      this.minimumStars = params['stars'] ? Number(params['stars']) : null;
      this.sortBy = params['sort'] ?? 'rating';
      this.pageNo = Number(params['page'] ?? 1) || 1;

      this.load();
    });
  }

  // ---------- loading ----------

  private load(): void {
    this.isLoading = true;

    this.agents
      .search({
        query: this.query,
        area: this.area,
        verifiedOnly: this.verifiedOnly,
        minimumStars: this.minimumStars,
        sortBy: this.sortBy,
        pageNo: this.pageNo,
        pageSize: this.pageSize
      })
      .subscribe((result) => {
        this.agencies = result.agencies ?? [];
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
        area: this.area || null,
        verified: this.verifiedOnly ? 'true' : null,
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

  setSort(value: string): void {
    this.sortBy = value;
    this.pageNo = 1;
    this.push();
  }

  clearFilters(): void {
    this.query = '';
    this.area = '';
    this.verifiedOnly = false;
    this.minimumStars = null;
    this.sortBy = 'rating';
    this.pageNo = 1;
    this.push();
  }

  get hasFilters(): boolean {
    return !!(this.query || this.area || this.verifiedOnly || this.minimumStars);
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
    const window = 5;
    const half = Math.floor(window / 2);

    let start = Math.max(1, this.pageNo - half);
    const end = Math.min(this.totalPages, start + window - 1);

    start = Math.max(1, end - window + 1);

    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }

  // ---------- drawing a card ----------

  initials(name: string): string {
    return String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?';
  }

  /** The agency's own colour behind its logo, with a sane one when it has none. */
  brand(agency: AgentSummary): string {
    const colour = String(agency.colorCode || '').trim();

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

  /**
   * The line under the star.
   *
   * The count matters as much as the average: 5.0 from one person and 5.0 from
   * forty are not the same claim, and showing only the star lets the first
   * impersonate the second.
   */
  ratingLabel(agency: AgentSummary): string {
    const count = agency.score?.totalReviewCount ?? 0;

    if (!agency.score?.stars) {
      return 'No reviews yet';
    }

    return `${agency.score.stars.toFixed(1)} · ${count} review${count === 1 ? '' : 's'}`;
  }
}
