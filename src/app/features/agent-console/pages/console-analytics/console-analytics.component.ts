import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { TenantAgentService, TenantAnalytics, TrendingAdvert } from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';

/**
 * View counts and advert performance.
 *
 * Every figure here is counted from rows that exist - views, applications,
 * inspections. Nothing is estimated or extrapolated: a number on a dashboard
 * that cannot be traced back to something that happened still gets decisions
 * made on it.
 *
 * The chart is drawn with plain elements rather than a charting library. It is
 * one series of daily totals; a dependency would be more code, not less.
 */
@Component({
  selector: 'app-console-analytics',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './console-analytics.component.html'
})
export class ConsoleAnalyticsComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);

  analytics: TenantAnalytics | null = null;
  isLoading = true;
  loadError = '';

  days = 30;
  readonly windows = [7, 30, 90];

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading = true;
    this.loadError = '';

    this.tenant.getAnalytics(this.days).subscribe({
      next: (analytics) => {
        this.isLoading = false;
        this.analytics = analytics;
      },
      error: (error) => {
        this.isLoading = false;
        this.analytics = null;
        this.loadError = error?.message || 'The figures could not be loaded.';
      }
    });
  }

  setWindow(days: number): void {
    this.days = days;
    this.load();
  }

  /** The tallest bar in the window; everything else is drawn relative to it. */
  get peak(): number {
    return Math.max(1, ...(this.analytics?.viewsByDay ?? []).map((p) => p.value));
  }

  /**
   * A percentage height. A day with views always gets a visible bar, however
   * small - rounding a real 1 down to nothing would draw it as a quiet day.
   */
  barHeight(value: number): string {
    if (value <= 0) {
      return '2px';
    }

    return `${Math.max(6, Math.round((value / this.peak) * 100))}%`;
  }

  get biggestSlice(): number {
    return Math.max(1, ...(this.analytics?.statusBreakdown ?? []).map((s) => s.value));
  }

  sliceWidth(value: number): string {
    return `${Math.round((value / this.biggestSlice) * 100)}%`;
  }

  /** Built here rather than concatenated in the template, where the date pipe
   *  returns a nullable string. */
  pointTitle(point: { date: string; value: number }): string {
    const date = new Date(point.date);
    const label = isNaN(date.getTime()) ? point.date : date.toLocaleDateString();
    return `${label}: ${point.value}`;
  }

  get firstDay(): string | null {
    return this.analytics?.viewsByDay?.[0]?.date ?? null;
  }

  get lastDay(): string | null {
    const points = this.analytics?.viewsByDay ?? [];
    return points.length > 0 ? points[points.length - 1].date : null;
  }

  /**
   * How a listing is moving, in words.
   *
   * A listing with no earlier views is "new" rather than up by some
   * percentage: going from nothing to three is not an infinite improvement,
   * and printing one makes every other figure on the page look invented.
   */
  trendLabel(advert: TrendingAdvert): string {
    if (advert.changePercent === null) {
      return `+${advert.recentViews}`;
    }

    const rounded = Math.round(advert.changePercent);
    return `${rounded > 0 ? '+' : ''}${rounded}%`;
  }

  trendIcon(advert: TrendingAdvert): string {
    if (advert.changePercent === null || advert.changePercent > 0) {
      return 'mdi-trending-up';
    }

    return advert.changePercent < 0 ? 'mdi-trending-down' : 'mdi-trending-neutral';
  }

  trendClass(advert: TrendingAdvert): string {
    if (advert.changePercent === null || advert.changePercent > 0) {
      return 'good';
    }

    return advert.changePercent < 0 ? 'danger' : '';
  }
}
