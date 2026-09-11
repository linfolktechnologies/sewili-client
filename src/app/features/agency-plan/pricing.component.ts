import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { AgencyPlanService, AgentPlan } from './agency-plan.service';
import { AuthLoginService } from '../auth/auth.service';
import { PlanMatrixComponent } from './plan-matrix.component';

/**
 * What it costs to run an agency on Sewili.
 *
 * Two ways to buy the same thing, so the page is a toggle rather than a row of
 * competing tiers: the choice is how often you pay, not what you get. Showing
 * the yearly plan's monthly equivalent is what makes that choice answerable
 * without arithmetic.
 */
@Component({
  selector: 'app-pricing',
  standalone: true,
  imports: [CommonModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe, PlanMatrixComponent],
  templateUrl: './pricing.component.html',
  styleUrl: './pricing.component.scss'
})
export class PricingComponent implements OnInit {
  private readonly plans_ = inject(AgencyPlanService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthLoginService);

  plans: AgentPlan[] = [];
  interval: 'Monthly' | 'Yearly' = 'Yearly';

  isLoading = true;
  isStarting = false;
  loadError = '';

  /** Set when they already hold a plan, so the page offers the next step. */
  hasPlan = false;
  awaitingDetails = false;

  /**
   * Which tier and which row to highlight, when an upgrade prompt sent them.
   *
   * Somebody who arrives here after being refused something needs to find the
   * reason on a table of fifteen rows. Landing on the price list with no idea
   * which line was the problem is how a paywall becomes a dead end.
   */
  highlightPlan = '';
  highlightFeature = '';

  ngOnInit(): void {
    // Restores the choice somebody made before being asked to sign in. Without
    // it they come back to the default and have to pick again, which reads as
    // the site having forgotten.
    this.highlightPlan = String(this.route.snapshot.queryParamMap.get('plan') || '').trim().toUpperCase();
    this.highlightFeature = String(this.route.snapshot.queryParamMap.get('feature') || '').trim().toUpperCase();

    const wanted = String(this.route.snapshot.queryParamMap.get('interval') || '').trim();

    if (wanted === 'Monthly' || wanted === 'Yearly') {
      this.interval = wanted;
    }

    this.plans_.getPlans().subscribe({
      next: (plans) => {
        this.isLoading = false;
        this.plans = plans;
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = error?.message || 'The plans could not be loaded.';
      }
    });

    // Only for somebody signed in. This is a public page and most of the
    // people reading it have no account, so asking what plan they hold answers
    // 401 - and a 401 is read everywhere else as an expired session, which
    // would log a visitor out of nothing on the way to being sold to.
    if (!this.auth.loggedIn()) {
      return;
    }

    // Somebody who already paid should not be sold to again - they should be
    // sent to whatever is actually outstanding.
    this.plans_.getMine().subscribe((mine) => {
      this.hasPlan = mine?.isActive === true;
      this.awaitingDetails = mine?.awaitingAgencyDetails === true;

      if (this.awaitingDetails) {
        this.router.navigate(['/agency/setup']);
      }
    });
  }

  get shown(): AgentPlan | undefined {
    return this.plans.find((p) => p.billingInterval === this.interval);
  }

  get monthly(): AgentPlan | undefined {
    return this.plans.find((p) => p.billingInterval === 'Monthly');
  }

  get yearly(): AgentPlan | undefined {
    return this.plans.find((p) => p.billingInterval === 'Yearly');
  }

  choose(interval: 'Monthly' | 'Yearly'): void {
    this.interval = interval;
  }

  /** Sends them to Stripe. The plan is granted when the payment lands, not here. */
  start(): void {
    const plan = this.shown;

    if (!plan) {
      return;
    }

    // Checkout needs an account: Stripe is told who is buying, and the plan is
    // recorded against them when the payment lands. A signed-out visitor
    // pressing this would otherwise post to an authenticated endpoint, get a
    // 401, and have it read as an expired session - so they are sent to sign in
    // and brought straight back to the price they picked.
    if (!this.auth.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: `/pricing?interval=${this.interval}` }
      });
      return;
    }

    this.isStarting = true;
    this.loadError = '';

    this.plans_.checkout(plan.productCode).subscribe({
      next: (checkout) => {
        this.isStarting = false;

        if (checkout?.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }

        this.loadError = 'The payment page could not be opened.';
      },
      error: (error) => {
        this.isStarting = false;

        // The API's own words: it knows whether the caller already has a plan,
        // already belongs to an agency, or has no address to bill.
        this.loadError = error?.message || 'That could not be started.';
      }
    });
  }

  /** What the agency includes. Read from the plan, so the copy lives in one place. */
  readonly included = [
    'agency.featureDashboard',
    'agency.featureStaff',
    'agency.featureApprove',
    'agency.featureBranding',
    'agency.featureVerify',
    'agency.featureAnalytics'
  ];
}
