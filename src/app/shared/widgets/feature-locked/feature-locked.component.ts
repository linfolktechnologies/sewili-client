import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PermissionsService } from '../../services/permissions.service';

/**
 * What a panel shows in place of a feature the plan does not carry.
 *
 * Paired with *hasFeature's else branch:
 *
 *   <div *hasFeature="FEATURE.analyticsDashboard; else locked"> ... </div>
 *   <ng-template #locked>
 *     <app-feature-locked title="Analytics" plan="PREMIUM"></app-feature-locked>
 *   </ng-template>
 *
 * Showing something is the point. Hiding a feature entirely means somebody
 * paying for Standard never learns Premium exists, and the screen quietly
 * becomes emptier the less you pay - which reads as the site having less to
 * offer rather than the plan having less in it.
 */
@Component({
  selector: 'app-feature-locked',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="rounded-md border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
      <div class="mx-auto mb-3 size-10 rounded-full bg-blue-600/10 flex items-center justify-center">
        <i class="mdi mdi-lock-outline text-blue-600 text-xl"></i>
      </div>

      <h6 class="font-semibold mb-1">{{ title }}</h6>

      <p class="text-slate-400 text-sm mb-4">
        {{ description || 'Included with ' + planName + ' and above.' }}
      </p>

      <a [routerLink]="['/pricing']" [queryParams]="{ plan: plan, feature: feature }"
         class="btn btn-sm bg-blue-600 hover:bg-blue-700 border-blue-600 hover:border-blue-700 text-white rounded-md">
        See plans
      </a>
    </div>
  `
})
export class FeatureLockedComponent {
  private readonly permissions = inject(PermissionsService);

  /** What is behind the lock, in words. */
  @Input() title = 'Not in your plan';

  /** Overrides the default sentence when something more specific is worth saying. */
  @Input() description?: string;

  /** The plan code that carries it, so the price list opens on the right tier. */
  @Input() plan = 'STANDARD';

  /** The feature code, carried through so the pricing page can highlight the row. */
  @Input() feature = '';

  get planName(): string {
    return this.plan.charAt(0) + this.plan.slice(1).toLowerCase();
  }

  /** The plan they are on now. Read by templates that want to say so. */
  get currentPlan(): string {
    return this.permissions.planCode();
  }
}
