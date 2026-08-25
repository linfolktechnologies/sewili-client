import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { UserPlanService } from './user-plan.service';

/**
 * Where Stripe sends a private buyer back to, and a page nobody should have to
 * read.
 *
 * Its whole job is to settle the payment and then get out of the way: back to
 * the conversation they were trying to start when the paywall stopped them.
 * Somebody who paid to send a message should not land on a receipt and have to
 * work out how to return - the thing they wanted is one step away and the site
 * already knows what it was.
 *
 * The destination comes off the subscription row, not off the URL. It was
 * checked when the checkout started, so it cannot be edited into somewhere
 * else on the way back.
 */
@Component({
  selector: 'app-plan-complete',
  standalone: true,
  imports: [CommonModule, NavbarFullComponent, TranslatePipe],
  templateUrl: './plan-complete.component.html',
  styleUrl: './plan-complete.component.scss'
})
export class PlanCompleteComponent implements OnInit {
  private readonly plans = inject(UserPlanService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  isSettling = true;
  isPaid = false;
  message = '';

  /** Where they were going. Shown as a link if the automatic hop is missed. */
  destination = '/messages';

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const subscriptionId = Number(params.get('userPlan') || 0);
    const sessionId = params.get('session_id');

    if (!subscriptionId) {
      this.isSettling = false;
      this.message = 'plans.completeUnknown';
      return;
    }

    this.plans.confirm(subscriptionId, sessionId).subscribe({
      next: (subscription) => {
        this.isSettling = false;
        this.isPaid = subscription?.isActive === true;
        this.destination = this.safeReturn(subscription?.returnPath) || '/messages';

        if (!this.isPaid) {
          // The webhook is the authority and it can be a moment behind. Said
          // plainly rather than shown as a failure: the money may well have
          // left, and telling somebody their payment failed when it did not is
          // worse than telling them to wait.
          this.message = 'plans.completePending';
          return;
        }

        this.message = 'plans.completePaid';

        // Long enough to read the line, short enough not to feel stuck.
        setTimeout(() => this.router.navigateByUrl(this.destination), 1200);
      },
      error: () => {
        this.isSettling = false;
        this.message = 'plans.completeFailed';
      }
    });
  }

  go(): void {
    this.router.navigateByUrl(this.destination);
  }

  private safeReturn(candidate: string | null | undefined): string | null {
    const value = String(candidate || '').trim();

    if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
      return null;
    }

    return value;
  }
}
