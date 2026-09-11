import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

/** What the server said was missing, and what would fix it. */
export interface UpgradeRequired {
  /** The feature code, e.g. "PROPERTY_HISTORY". */
  feature: string;

  /** Its name in words, when the server sent one. */
  featureName?: string | null;

  /** The cheapest plan that carries it, e.g. "STANDARD". */
  upgradeTo?: string | null;

  /** Set when a ceiling was reached rather than a switch being off. */
  limit?: number | null;
  used?: number | null;
}

/**
 * Where a refusal for want of a plan is turned into an offer.
 *
 * The server answers 402 with the feature that was missing and the cheapest
 * plan that carries it, and this is what the whole site reads that answer
 * through - one place, so the prompt is the same wherever somebody meets it,
 * and so the wording is not written eleven times.
 *
 * Held as a signal rather than shown as a toast from here. A toast is the wrong
 * shape for this: it disappears, it cannot carry a price, and the thing being
 * refused is usually the thing the person came to do. The banner component
 * renders it, and the interceptor only records it.
 */
@Injectable({ providedIn: 'root' })
export class UpgradePromptService {
  private readonly router = inject(Router);

  private readonly required = signal<UpgradeRequired | null>(null);

  /** The refusal currently being shown, if any. */
  readonly pending = this.required.asReadonly();

  /**
   * Records a refusal. Called by the interceptor, and by any screen that
   * decides locally rather than waiting to be told.
   */
  require(refusal: UpgradeRequired): void {
    this.required.set(refusal);
  }

  /** Dismissed, without buying anything. */
  clear(): void {
    this.required.set(null);
  }

  /**
   * Takes them to the price list, remembering where they were.
   *
   * The return path matters more than it looks: somebody stopped halfway
   * through writing a listing should come back to the listing, not to the home
   * page with their work gone.
   */
  goToPricing(): void {
    const refusal = this.required();
    this.required.set(null);

    this.router.navigate(['/pricing'], {
      queryParams: {
        returnUrl: this.router.url,
        ...(refusal?.upgradeTo ? { plan: refusal.upgradeTo } : {}),
        ...(refusal?.feature ? { feature: refusal.feature } : {})
      }
    });
  }

  /**
   * Reads a 402 body into a refusal, or returns null if it is not one.
   *
   * Tolerant about the casing because the API answers in both shapes depending
   * on which serializer wrote it, and a prompt that fails to appear is worse
   * than one that appears without a plan name.
   */
  static parse(body: any): UpgradeRequired | null {
    if (!body) {
      return null;
    }

    const code = body.code ?? body.Code;

    if (code !== 'FEATURE_NOT_IN_PLAN' && code !== 'QUOTA_EXCEEDED') {
      return null;
    }

    return {
      feature: body.feature ?? body.Feature ?? '',
      featureName: body.featureName ?? body.FeatureName ?? null,
      upgradeTo: body.upgradeTo ?? body.UpgradeTo ?? null,
      limit: body.limit ?? body.Limit ?? null,
      used: body.used ?? body.Used ?? null
    };
  }
}
