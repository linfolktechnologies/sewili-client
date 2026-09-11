import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { UpgradePromptService } from '../../services/upgrade-prompt.service';

/**
 * The one dialog shown when something was refused for want of a plan.
 *
 * Mounted once, beside the router outlet, rather than per screen: a refusal can
 * come back from any request on any page, including ones with no idea a paywall
 * exists, and a prompt that only appears where somebody remembered to put it is
 * a paywall that reads as a broken button everywhere else.
 *
 * It says what was refused and what fixes it. Not "access denied", which is
 * what a 403 means and is a dead end - this one has an answer, and the answer
 * is a price.
 */
@Component({
  selector: 'app-upgrade-prompt',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div *ngIf="prompt.pending() as refusal"
         class="fixed inset-0 z-[1050] flex items-center justify-center p-4 bg-slate-900/60"
         (click)="prompt.clear()">
      <div class="bg-white dark:bg-slate-900 rounded-md shadow-lg max-w-[420px] w-full p-6"
           (click)="$event.stopPropagation()">

        <h5 class="text-lg font-semibold mb-2">
          {{ refusal.limit != null ? 'You have used this month&apos;s allowance' : 'Not included in your plan' }}
        </h5>

        <p class="text-slate-500 dark:text-slate-400 text-sm mb-5">
          <ng-container *ngIf="refusal.limit != null; else notIncluded">
            Your plan includes {{ refusal.limit }} of these a month, and you have
            used {{ refusal.used }}. Upgrading raises the limit straight away.
          </ng-container>

          <ng-template #notIncluded>
            {{ refusal.featureName || 'That feature' }} comes with
            {{ planName(refusal.upgradeTo) }} and above.
          </ng-template>
        </p>

        <div class="flex gap-3">
          <button type="button" (click)="prompt.goToPricing()"
                  class="btn bg-blue-600 hover:bg-blue-700 border-blue-600 hover:border-blue-700 text-white rounded-md flex-1">
            See plans
          </button>

          <button type="button" (click)="prompt.clear()"
                  class="btn bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md">
            Not now
          </button>
        </div>
      </div>
    </div>
  `
})
export class UpgradePromptComponent {
  readonly prompt = inject(UpgradePromptService);

  /**
   * Plan codes are shouted in the database and read badly on screen. The names
   * are not translated here: they are product names, and Standard is called
   * Standard in every language the site speaks.
   */
  planName(code: string | null | undefined): string {
    if (!code) {
      return 'a paid plan';
    }

    const name = code.charAt(0) + code.slice(1).toLowerCase();
    return name === 'Agent' ? 'the Agent plan' : name;
  }
}
