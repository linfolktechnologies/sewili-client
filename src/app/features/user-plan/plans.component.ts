import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AuthLoginService } from '../auth/auth.service';
import { UserPlan, UserPlanService } from './user-plan.service';

/**
 * What a private person can buy for their own account.
 *
 * Deliberately not /pricing, which sells the right to run an agency. That is a
 * different product for a different buyer, and putting the two on one page
 * would ask somebody who wants to send one message whether they would like to
 * become an estate agency.
 *
 * Two ways to buy the same thing, so the page is a toggle rather than a row of
 * competing tiers: the choice is how often you pay, not what you get. Inventing
 * a Premium tier to fill the row would mean selling a difference the code does
 * not enforce.
 */
@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe],
  templateUrl: './plans.component.html',

  // The agency pricing page's styles, on purpose. These are two pricing pages
  // on one site and they should be indistinguishable; a second copy of 279
  // lines would drift the first time either was touched.
  styleUrl: '../agency-plan/pricing.component.scss'
})
export class PlansComponent implements OnInit {
  private readonly plans_ = inject(UserPlanService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthLoginService);

  plans: UserPlan[] = [];
  interval: 'Monthly' | 'Yearly' = 'Yearly';

  isLoading = true;
  isStarting = false;
  loadError = '';

  /** Set when they already hold a plan, so the page stops selling. */
  hasPlan = false;

  /**
   * Why they were sent here. "messaging" is the only reason today, and it is
   * what turns this from a price list somebody wandered onto into an answer to
   * the thing they just tried to do.
   */
  reason = '';

  /**
   * Where to put them once they have paid - the page they were on when the
   * paywall stopped them. Carried to the server at checkout and read back
   * after, so it survives the trip through Stripe.
   */
  returnPath: string | null = null;

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;

    this.reason = String(params.get('reason') || '').trim();
    this.returnPath = this.safeReturn(params.get('returnUrl'));

    // Restores the choice somebody made before being asked to sign in. Without
    // it they come back to the default and have to pick again, which reads as
    // the site having forgotten.
    const wanted = String(params.get('interval') || '').trim();

    if (wanted === 'Monthly' || wanted === 'Yearly') {
      this.interval = wanted;
    }

    this.plans_.getPlans().subscribe({
      next: (plans) => {
        this.isLoading = false;
        this.plans = plans;

        if (plans.length && !plans.some((plan) => plan.billingInterval === this.interval)) {
          this.interval = plans[0].billingInterval === 'Monthly' ? 'Monthly' : 'Yearly';
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = error?.message || 'The plans could not be loaded.';
      }
    });

    // Only for somebody signed in. This is a public page, and asking what plan
    // a visitor holds answers 401 - which is read everywhere else as an expired
    // session, and would log a visitor out of nothing on the way to being sold
    // to.
    if (!this.auth.loggedIn()) {
      return;
    }

    this.plans_.getMine().subscribe((mine) => {
      this.hasPlan = mine?.isActive === true;
    });
  }

  get shown(): UserPlan | undefined {
    return this.plans.find((plan) => plan.billingInterval === this.interval);
  }

  get monthly(): UserPlan | undefined {
    return this.plans.find((plan) => plan.billingInterval === 'Monthly');
  }

  get yearly(): UserPlan | undefined {
    return this.plans.find((plan) => plan.billingInterval === 'Yearly');
  }

  choose(interval: 'Monthly' | 'Yearly'): void {
    this.interval = interval;
  }

  /** Where the "carry on" link goes for somebody who is already on a plan. */
  get continueTo(): string {
    return this.returnPath || '/messages';
  }

  /** Sends them to Stripe. The plan is granted when the payment lands, not here. */
  start(): void {
    const plan = this.shown;

    if (!plan) {
      return;
    }

    // Checkout needs an account: Stripe is told who is buying, and the plan is
    // recorded against them when the payment lands. A signed-out visitor
    // pressing this would post to an authenticated endpoint, collect a 401, and
    // have it read as an expired session - so they are sent to sign in and
    // brought back to the price they picked, still carrying where they were
    // headed.
    if (!this.auth.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.selfUrl() }
      });
      return;
    }

    this.isStarting = true;
    this.loadError = '';

    this.plans_.checkout(plan.productCode, this.returnPath).subscribe({
      next: (checkout) => {
        this.isStarting = false;

        if (checkout?.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }

        this.loadError = 'The payment page could not be opened.';
      },
      error: (error) => {
        // The API's own words: it knows whether the caller already has a plan
        // or has no address to bill.
        this.isStarting = false;
        this.loadError = error?.message || 'That could not be started.';
      }
    });
  }

  /** This page, with everything it was opened with, for the round trip to sign-in. */
  private selfUrl(): string {
    const parts = [`interval=${this.interval}`];

    if (this.reason) {
      parts.push(`reason=${encodeURIComponent(this.reason)}`);
    }

    if (this.returnPath) {
      parts.push(`returnUrl=${encodeURIComponent(this.returnPath)}`);
    }

    return `/plans?${parts.join('&')}`;
  }

  /**
   * A relative path on this site, or nothing.
   *
   * The server checks this again when the checkout starts - it is the one that
   * matters - but a destination that arrived in the address bar should not be
   * followed here either.
   */
  private safeReturn(candidate: string | null): string | null {
    const value = String(candidate || '').trim();

    if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
      return null;
    }

    return value;
  }

  /** What the plan unlocks. One line, because one thing is enforced. */
  readonly included = [
    'plans.featureMessaging',
    'plans.featureInbox',
    'plans.featureCancel'
  ];
}
