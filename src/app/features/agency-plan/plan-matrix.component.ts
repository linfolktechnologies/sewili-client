import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth/auth.service';
import { PermissionsService } from '../../shared/services/permissions.service';
import {
  CataloguePlan,
  PlanCatalogueService,
  PlanFeatureValue
} from './plan-catalogue.service';
import { UserPlanService } from '../user-plan/user-plan.service';

/** Shared by every cell a plan does not carry, so the map holds one of them. */
const MISSING = { included: false, label: '' } as const;

/**
 * The four tiers, side by side, with what each one carries.
 *
 * Drawn from the catalogue rather than written out here, so the page and the
 * charge cannot disagree. The columns are the plans, the rows are the features
 * in the order the catalogue gives them, and a plan that lacks a feature shows
 * a dash rather than hiding the row - somebody deciding what to buy needs to
 * see what they are not getting.
 *
 * The Agent column is a link rather than a buy button: an agency subscription
 * is bought monthly or yearly with its own choice to make, and that is the
 * agency pricing section further down the page.
 */
@Component({
  selector: 'app-plan-matrix',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plan-matrix.component.html'
})
export class PlanMatrixComponent implements OnInit {
  private readonly catalogue = inject(PlanCatalogueService);
  private readonly plans_ = inject(UserPlanService);
  private readonly permissions = inject(PermissionsService);
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  /** Highlights the tier an upgrade prompt sent them here for. */
  @Input() highlightPlan = '';

  /** Highlights the row they were refused, so the reason is easy to find. */
  @Input() highlightFeature = '';

  plans: CataloguePlan[] = [];

  /** Every feature any plan mentions, in catalogue order. The table's rows. */
  rows: { code: string; name: string; description?: string | null }[] = [];

  isLoading = true;
  isStarting = '';

  ngOnInit(): void {
    this.catalogue.getCatalogue().subscribe((plans) => {
      this.isLoading = false;
      this.plans = plans;
      this.rows = this.buildRows(plans);
      this.buildCells(plans);
    });

    // Only for somebody signed in: the price list is a public page, and asking
    // an anonymous visitor what plan they hold answers 401 - which is read
    // everywhere else as an expired session.
    if (this.auth.loggedIn()) {
      this.permissions.load().subscribe();
    }
  }

  /** The plan they are on now, so the page can say "current" instead of "buy". */
  get currentPlan(): string {
    return this.permissions.planCode();
  }

  isCurrent(plan: CataloguePlan): boolean {
    return !!this.currentPlan
      && plan.code.toUpperCase() === this.currentPlan.toUpperCase();
  }

  valueFor(plan: CataloguePlan, code: string): PlanFeatureValue | undefined {
    return plan.features.find((feature) => feature.code === code);
  }

  /**
   * What goes in the cell: a tick, a number, "Unlimited", or nothing.
   *
   * Read from a map built once when the catalogue lands, not computed per
   * call. The table is fifteen rows by four columns and the template asks for
   * every cell on every change detection pass; returning a fresh object sixty
   * times a pass is work nobody sees and allocation nobody needs.
   */
  cell(plan: CataloguePlan, code: string): { included: boolean; label: string } {
    return this.cells.get(plan.code + '|' + code) ?? MISSING;
  }

  private readonly cells = new Map<string, { included: boolean; label: string }>();

  private buildCells(plans: CataloguePlan[]): void {
    this.cells.clear();

    for (const plan of plans) {
      for (const feature of plan.features) {
        const described = PlanCatalogueService.describe(feature);

        this.cells.set(
          plan.code + '|' + feature.code,
          described === null ? MISSING : { included: true, label: described });
      }
    }
  }

  /**
   * Starts checkout for a personal plan.
   *
   * The agency tier is deliberately not bought here - it has an interval to
   * choose and an agency to describe afterwards, which is a different flow and
   * lives in the section below.
   */
  choose(plan: CataloguePlan): void {
    if (plan.audience === 'Agency') {
      this.router.navigate([], { fragment: 'agency-plans' });
      return;
    }

    if (plan.billingModel === 'Free' || this.isCurrent(plan)) {
      return;
    }

    if (!this.auth.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: `/pricing?plan=${plan.code}` }
      });
      return;
    }

    if (!plan.productCode) {
      this.toastr.error('That plan is not on sale yet.');
      return;
    }

    this.isStarting = plan.code;

    this.plans_.checkout(plan.productCode, this.router.url).subscribe({
      next: (checkout) => {
        this.isStarting = '';

        if (checkout?.checkoutUrl) {
          window.location.href = checkout.checkoutUrl;
          return;
        }

        this.toastr.error('Checkout could not be started. Try again in a moment.');
      },
      error: (error) => {
        this.isStarting = '';
        this.toastr.error(error?.message || 'Checkout could not be started.');
      }
    });
  }

  /**
   * One row per feature, in the order the catalogue lists them.
   *
   * Built from every plan rather than from the richest one: a feature only the
   * Agent tier carries still needs a row, and taking the rows from Premium
   * alone would silently drop employee management off the table.
   */
  private buildRows(plans: CataloguePlan[]) {
    const seen = new Map<string, { code: string; name: string; description?: string | null; order: number }>();

    for (const plan of plans) {
      for (const feature of plan.features) {
        if (!seen.has(feature.code)) {
          seen.set(feature.code, {
            code: feature.code,
            name: feature.name,
            description: feature.description,
            order: feature.displayOrder
          });
        }
      }
    }

    return [...seen.values()]
      .sort((left, right) => left.order - right.order)
      .map(({ code, name, description }) => ({ code, name, description }));
  }
}
