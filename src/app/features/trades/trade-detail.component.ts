import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { SeoService } from '../../shared/services/seo.service';
import { ReviewListComponent } from '../agents/review-list.component';
import { StarRatingComponent } from '../agents/star-rating.component';
import { TradeContact, TradeProfileDetail, TradeSummary, TradesService } from './trades.service';
import { TradeScheduleComponent } from './trade-schedule.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';

/**
 * One tradesperson's page.
 *
 * The same page an agency gets, for the same reason: this is where somebody
 * decides whether to let a stranger into their house, and the things that
 * decision rests on - what they do, where, how long they have done it, and
 * what the last twenty customers said - belong in one place.
 *
 * The telephone number is the one thing that is not simply printed. It is
 * encrypted in the database and fetched on demand, and whether this visitor may
 * fetch it was decided by the server and arrived with the profile. The button
 * is drawn from that answer rather than from a guess here, because two quite
 * different things grant it - a paid plan, or managing a tenancy - and only
 * one of them is visible to the browser.
 */
@Component({
  selector: 'app-trade-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    NavbarFullComponent,
    FooterComponent,
    StarRatingComponent,
    ReviewListComponent,
    TradeScheduleComponent,
    TranslatePipe
  ],
  templateUrl: './trade-detail.component.html',
  styleUrl: './trade-detail.component.scss'
})
export class TradeDetailComponent implements OnInit {
  private readonly trades = inject(TradesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);

  profile: TradeProfileDetail | null = null;
  isLoading = true;
  notFound = false;

  // ---------- the number ----------

  contact: TradeContact | null = null;
  isRevealing = false;

  /** What the server said when it refused. Shown where the number would be. */
  revealError = '';

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const code = params.get('tradeCode') ?? '';

      this.isLoading = true;
      this.notFound = false;
      this.contact = null;
      this.revealError = '';

      this.trades.detail(code).subscribe((profile) => {
        this.profile = profile;
        this.isLoading = false;
        this.notFound = !profile;

        if (profile) {
          this.applySeo(profile.worker);
        }
      });
    });
  }

  private applySeo(worker: TradeSummary): void {
    const where = worker.baseCity ? ` in ${worker.baseCity}` : '';

    this.seo.apply({
      title: `${worker.fullName} — ${worker.primaryTradeName}${where}`,
      description:
        worker.headline ||
        `${worker.fullName} is a ${worker.primaryTradeName.toLowerCase()}${where} on Sewili. `
          + 'See ratings from people who hired them.',
      canonicalPath: `/trades/${worker.tradeCode}`
    });
  }

  // ---------- the number ----------

  /**
   * Fetches the number.
   *
   * Only ever reached from a button the server said to draw, but the request
   * is still the check - the button is a convenience and the endpoint is the
   * lock. A refusal is printed in the server's own words, because "you need
   * Premium" and "sign in" lead to different places.
   */
  reveal(): void {
    if (!this.profile || this.isRevealing || this.contact) {
      return;
    }

    this.isRevealing = true;
    this.revealError = '';

    this.trades.contact(this.profile.worker.tradeCode).subscribe({
      next: (contact) => {
        this.contact = contact;
        this.isRevealing = false;
      },
      error: (error) => {
        this.isRevealing = false;
        this.revealError =
          error?.error?.responseBody?.description ||
          'That number could not be shown just now.';
      }
    });
  }

  /** Where the "why can't I see this" button should send them. */
  goToPlans(): void {
    this.router.navigate(['/plans']);
  }

  goToLogin(): void {
    this.router.navigate(['/auth/login'], {
      queryParams: { returnUrl: this.router.url }
    });
  }

  // ---------- drawing ----------

  get worker(): TradeSummary | null {
    return this.profile?.worker ?? null;
  }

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

  brand(worker: TradeSummary): string {
    const colour = String(worker.company?.colorCode || '').trim();

    if (/^#?[0-9a-f]{6}$/i.test(colour)) {
      return colour.startsWith('#') ? colour : `#${colour}`;
    }

    return TRADE_COLOURS[worker.primaryTrade] ?? '#1d4ed8';
  }

  icon(trade: number): string {
    return TRADE_ICONS[trade] ?? 'mdi-tools';
  }

  hide(event: Event): void {
    const target = event.target as HTMLElement | null;

    if (target) {
      target.style.display = 'none';
    }
  }

  ratingLabel(worker: TradeSummary): string {
    const count = worker.score?.totalReviewCount ?? 0;

    if (!worker.score?.stars) {
      return 'No reviews yet';
    }

    return `${worker.score.stars.toFixed(1)} out of 5 · ${count} review${count === 1 ? '' : 's'}`;
  }

  rateLabel(worker: TradeSummary): string {
    return worker.hourlyRate ? `Rs ${worker.hourlyRate.toLocaleString()} / hour` : 'Ask for a quote';
  }

  /** A telephone number as a link, so tapping it on a phone rings it. */
  telHref(value: string | null | undefined): string {
    return `tel:${String(value || '').replace(/[^\d+]/g, '')}`;
  }
}

const TRADE_COLOURS: Record<number, string> = {
  1: '#78716c',
  2: '#ca8a04',
  3: '#0284c7',
  4: '#0d9488',
  5: '#c026d3',
  6: '#475569',
  7: '#b45309',
  8: '#dc2626',
  9: '#ea580c',
  10: '#0891b2',
  11: '#16a34a',
  12: '#2563eb',
  13: '#65a30d',
  14: '#7c3aed',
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
