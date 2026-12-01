import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Observable } from 'rxjs';
import { NavbarFullComponent } from '../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../shared/widgets/footer/footer.component';
import { TranslatePipe } from '../../shared/i18n/translate.pipe';
import { I18nService } from '../../shared/i18n/i18n.service';
import { DialogService } from '../../shared/services/dialog.service';
import { AgencyPlanService, AgentPlan, AgentSubscription } from './agency-plan.service';
import { AuthLoginService } from '../auth/auth.service';
import { PlanMatrixComponent, SubscribedPlan } from './plan-matrix.component';
import { UserPlanService, UserSubscription } from '../user-plan/user-plan.service';

/**
 * What it costs to run an agency on Sewili.
 *
 * Two ways to buy the same thing, so the page is a toggle rather than a row of
 * competing tiers: the choice is how often you pay, not what you get. Showing
 * the yearly plan's monthly equivalent is what makes that choice answerable
 * without arithmetic.
 *
 * For somebody already paying, it is also where they see what they are on and
 * stop it renewing. One account can hold two subscriptions at once - their own
 * personal plan and the agency they run - so both are read and each is shown
 * against its own tier.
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
  private readonly userPlans = inject(UserPlanService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthLoginService);
  private readonly dialog = inject(DialogService);
  private readonly toastr = inject(ToastrService);
  private readonly i18n = inject(I18nService);

  plans: AgentPlan[] = [];
  interval: 'Monthly' | 'Yearly' = 'Yearly';

  isLoading = true;
  isStarting = false;
  loadError = '';

  /** Set when they already hold a plan, so the page offers the next step. */
  hasPlan = false;
  awaitingDetails = false;

  /** The agency plan they hold, when they hold one. */
  agency: AgentSubscription | null = null;

  /** Their own personal plan, when they hold one. */
  personal: UserSubscription | null = null;

  /** What the tier cards draw as "your plan", with its renewal or end date. */
  subscribed: SubscribedPlan[] = [];

  /** Which subscription a cancel or resume is in flight for, so its link waits. */
  busy: SubscribedPlan['kind'] | '' = '';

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
      this.agency = this.hasPlan ? mine : null;

      // The cadence they pay on, so the card that opens is the one they hold.
      if (this.agency && !wanted && (this.agency.billingInterval === 'Monthly' || this.agency.billingInterval === 'Yearly')) {
        this.interval = this.agency.billingInterval;
      }

      this.refreshSubscribed();

      if (this.awaitingDetails) {
        this.router.navigate(['/agency/setup']);
      }
    });

    this.userPlans.getMine().subscribe((mine) => {
      this.personal = mine?.isActive === true ? mine : null;
      this.refreshSubscribed();
    });
  }

  /** Both tiers, Standard Agent first, for the billing period chosen. */
  get shownPlans(): AgentPlan[] {
    return this.plans
      .filter((p) => p.billingInterval === this.interval)
      .sort((a, b) => (a.tier === 'plus' ? 1 : 0) - (b.tier === 'plus' ? 1 : 0));
  }

  /** The best yearly saving, for the toggle's badge. */
  get yearlySaving(): number {
    return this.plans
      .filter((p) => p.billingInterval === 'Yearly')
      .reduce((best, p) => Math.max(best, p.savingPercent || 0), 0);
  }

  /** Which plan a switch is in flight for, so only its button waits. */
  switching = '';

  /** The agency subscription, as the tier cards and this section both draw it. */
  get agencySubscribed(): SubscribedPlan | undefined {
    return this.subscribed.find((plan) => plan.kind === 'agency');
  }

  /** "Standard" or "Premium", for the upgrade note. */
  get personalPlanName(): string {
    return this.subscribed.find((plan) => plan.kind === 'personal')?.name ?? '';
  }

  /** Whether this card is the agency plan they pay for. */
  isOwnPlan(plan: AgentPlan): boolean {
    return !!this.agency && plan.productCode === this.agency.productCode;
  }

  /** Whether this card is a bigger plan than the one they hold. */
  isUpgrade(plan: AgentPlan): boolean {
    return !!this.agency && plan.tier === 'plus' && (this.agency.tier ?? 'standard') !== 'plus';
  }

  /**
   * Moves their running plan to this card's tier or billing period, once they
   * have said so. Stripe prorates; an upgrade is charged the difference now.
   */
  async switchTo(plan: AgentPlan): Promise<void> {
    if (!this.agency || this.switching) {
      return;
    }

    const confirmed = await this.dialog.confirm(
      this.i18n.t(this.isUpgrade(plan) ? 'agency.switchUpgradeBody' : 'agency.switchBody', { plan: plan.tierName }),
      {
        title: this.i18n.t('agency.switchTitle', { plan: plan.tierName }),
        confirmText: this.i18n.t('agency.switchYes'),
        cancelText: this.i18n.t('subscription.confirmNo')
      });

    if (!confirmed) {
      return;
    }

    this.switching = plan.productCode;

    this.plans_.change(plan.productCode).subscribe({
      next: (updated) => {
        this.switching = '';

        if (updated) {
          this.agency = updated.isActive ? updated : null;
          this.hasPlan = !!this.agency;
        }

        this.refreshSubscribed();
        this.toastr.success(this.i18n.t('agency.switched', { plan: plan.tierName }));
      },
      error: (error) => {
        this.switching = '';
        this.toastr.error(error?.message || this.i18n.t('subscription.failed'));
      }
    });
  }

  choose(interval: 'Monthly' | 'Yearly'): void {
    this.interval = interval;
  }

  /** Which card's checkout is opening. */
  startingCode = '';

  /** Sends them to Stripe. The plan is granted when the payment lands, not here. */
  start(plan: AgentPlan): void {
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
        queryParams: { returnUrl: `/pricing?interval=${this.interval}#agency-plans` }
      });
      return;
    }

    this.isStarting = true;
    this.startingCode = plan.productCode;
    this.loadError = '';

    this.plans_.checkout(plan.productCode).subscribe({
      next: (checkout) => {
        this.isStarting = false;
        this.startingCode = '';

        if (checkout?.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }

        this.loadError = 'The payment page could not be opened.';
      },
      error: (error) => {
        this.isStarting = false;
        this.startingCode = '';

        // The API's own words: it knows whether the caller already has a plan,
        // already belongs to an agency, or has no address to bill.
        this.loadError = error?.message || 'That could not be started.';
      }
    });
  }

  /**
   * Stops a subscription renewing, once they have said so.
   *
   * Asked first, and the answer names the date: "cancel" is read by most
   * people as "lose it now", and the useful news is that they keep what they
   * paid for until the period ends.
   */
  async cancelSubscription(plan: SubscribedPlan): Promise<void> {
    if (this.busy) {
      return;
    }

    const date = this.formatDate(plan.periodEnd);
    const body = date
      ? this.i18n.t('subscription.confirmBody', { date })
      : this.i18n.t('subscription.confirmBodyNoDate');

    const confirmed = await this.dialog.confirm(
      plan.kind === 'agency' ? `${body} ${this.i18n.t('subscription.confirmAgency')}` : body,
      {
        title: this.i18n.t('subscription.confirmTitle', { plan: plan.name }),
        confirmText: this.i18n.t('subscription.confirmYes'),
        cancelText: this.i18n.t('subscription.confirmNo')
      });

    if (!confirmed) {
      return;
    }

    this.change(plan, 'cancel');
  }

  /** Takes a cancellation back, while the paid period is still running. */
  resumeSubscription(plan: SubscribedPlan): void {
    if (!this.busy) {
      this.change(plan, 'resume');
    }
  }

  private change(plan: SubscribedPlan, action: 'cancel' | 'resume'): void {
    this.busy = plan.kind;

    const request: Observable<AgentSubscription | UserSubscription | null> = plan.kind === 'agency'
      ? (action === 'cancel' ? this.plans_.cancel() : this.plans_.resume())
      : (action === 'cancel' ? this.userPlans.cancel() : this.userPlans.resume());

    request.subscribe({
      next: (updated: AgentSubscription | UserSubscription | null) => {
        this.busy = '';

        if (updated) {
          if (plan.kind === 'agency') {
            this.agency = (updated as AgentSubscription).isActive ? updated as AgentSubscription : null;
            this.hasPlan = !!this.agency;
          } else {
            this.personal = updated.isActive ? updated as UserSubscription : null;
          }
        }

        this.refreshSubscribed();
        this.toastr.success(this.i18n.t(action === 'cancel' ? 'subscription.cancelled' : 'subscription.resumed', { plan: plan.name }));
      },
      error: (error) => {
        this.busy = '';
        this.toastr.error(error?.message || this.i18n.t('subscription.failed'));
      }
    });
  }

  /** The tier each running subscription belongs to, for the cards above. */
  private refreshSubscribed(): void {
    const list: SubscribedPlan[] = [];

    if (this.personal) {
      const code = this.personalPlanCode(this.personal);

      list.push({
        kind: 'personal',
        planCode: code,
        name: code === 'PREMIUM' ? 'Premium' : 'Standard',
        interval: this.personal.billingInterval,
        periodEnd: this.personal.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: this.personal.cancelAtPeriodEnd === true
      });
    }

    if (this.agency) {
      list.push({
        kind: 'agency',
        planCode: 'AGENT',
        name: this.agency.tierName || 'Agent',
        interval: this.agency.billingInterval,
        periodEnd: this.agency.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: this.agency.cancelAtPeriodEnd === true
      });
    }

    this.subscribed = list;
  }

  /**
   * STANDARD or PREMIUM. The role the plan grants is the tier; the product
   * code is the fallback for a row written before roles followed the product.
   */
  private personalPlanCode(subscription: UserSubscription): string {
    const role = String(subscription.role ?? '').trim().toUpperCase();
    const product = String(subscription.productCode ?? '').trim().toLowerCase();

    return role === 'PREMIUM' || product.startsWith('user-premium') ? 'PREMIUM' : 'STANDARD';
  }

  private formatDate(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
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
