import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  AdvertPerformance,
  TenantAdvert,
  TenantAgentService,
  TenantAnalytics,
  TenantContext
} from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';

/**
 * The landing page of the console.
 *
 * Answers one question - is anything waiting for me? - before it shows any
 * totals. Adverts pending a decision and live listings nobody has seen are the
 * only two things here somebody can act on today, so they come first and the
 * counts sit underneath them.
 */
@Component({
  selector: 'app-console-overview',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './console-overview.component.html'
})
export class ConsoleOverviewComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);

  context: TenantContext | null = null;
  analytics: TenantAnalytics | null = null;
  pending: TenantAdvert[] = [];

  isLoading = true;
  loadError = '';

  ngOnInit(): void {
    // One round trip's worth of waiting rather than three, and the page draws
    // complete instead of filling in a piece at a time.
    forkJoin({
      context: this.tenant.getContext().pipe(catchError(() => of(null))),
      analytics: this.tenant.getAnalytics(30).pipe(catchError(() => of(null))),
      pending: this.tenant.getAdverts('PendingApproval').pipe(catchError(() => of([] as TenantAdvert[])))
    }).subscribe({
      next: (result) => {
        this.isLoading = false;
        this.context = result.context;
        this.analytics = result.analytics;
        this.pending = result.pending;

        if (!result.context) {
          this.loadError = 'The agency could not be loaded.';
        }
      },
      error: () => {
        this.isLoading = false;
        this.loadError = 'The agency could not be loaded.';
      }
    });
  }

  get needsAttention(): AdvertPerformance[] {
    return this.analytics?.needsAttention ?? [];
  }

  get topAdverts(): AdvertPerformance[] {
    return this.analytics?.topAdverts ?? [];
  }
}
