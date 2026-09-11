import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One row of a plan's feature list, as the price list shows it. */
export interface PlanFeatureValue {
  code: string;
  name: string;
  description?: string | null;

  /** Flag or Limit. Decides whether the value is a tick or a number. */
  type: 'Flag' | 'Limit' | string;

  displayOrder: number;

  /** "true", "false", "10", or "-1" for unlimited. */
  value: string;
}

/** One tier on the price list. */
export interface CataloguePlan {
  code: string;
  name: string;
  tagline?: string | null;

  /** User or Agency. The two ladders are sold to different people. */
  audience: string;

  /** Free, Flat or PerSeat. */
  billingModel: string;

  priceLkr: number;
  rank: number;
  isPopular: boolean;
  productCode?: string | null;
  features: PlanFeatureValue[];
}

/**
 * The price list, read from the server.
 *
 * Not a constant in this file, which is the point. What Standard includes is a
 * table an administrator edits; a copy of it here would be a second price list
 * that goes stale the first time somebody changes the first one, and the one
 * customers read would be the stale one.
 */
@Injectable({ providedIn: 'root' })
export class PlanCatalogueService {
  private readonly http = inject(HttpClient);
  // No "api/" here. The gateway's cluster address already ends in /api and the
  // route forwards the rest of the path onto it, so a client that spells the
  // prefix out asks for /api/api/... and gets a 404 - which is what happened.
  // Every other service in this app follows the same rule.
  private readonly url = `${environment.paymentUrl}plans/catalogue`;

  private cached: Observable<CataloguePlan[]> | null = null;

  /**
   * Every plan on sale, cheapest first.
   *
   * Shared between callers: the pricing page, the upgrade prompt and the
   * account screen can all ask on the same navigation, and three requests to
   * draw one price list is three chances to show three different prices.
   */
  getCatalogue(audience?: 'User' | 'Agency'): Observable<CataloguePlan[]> {
    if (!audience && this.cached) {
      return this.cached;
    }

    const request = this.http
      .get<any>(audience ? `${this.url}?audience=${audience}` : this.url)
      .pipe(
        map((response) => {
          const content = response?.responseBody?.content
            ?? response?.ResponseBody?.Content
            ?? [];

          return (content as CataloguePlan[])
            .slice()
            .sort((left, right) => (left.rank ?? 0) - (right.rank ?? 0));
        }),

        // An empty list rather than an error. The price list is decoration on
        // most of the screens that ask for it, and a failed sales page should
        // not take a working feature down with it.
        catchError(() => of([] as CataloguePlan[])),
        shareReplay(1)
      );

    if (!audience) {
      this.cached = request;
    }

    return request;
  }

  /** Whether a feature value reads as included. */
  static isIncluded(feature: PlanFeatureValue): boolean {
    if (feature.type === 'Limit') {
      const number = Number(feature.value);
      return Number.isFinite(number) && number !== 0;
    }

    return String(feature.value).toLowerCase() === 'true';
  }

  /**
   * How a value reads on the price list: a tick, a number, or "Unlimited".
   *
   * Returns null for something the plan does not include, so the template can
   * decide between a dash and leaving the row out entirely.
   */
  static describe(feature: PlanFeatureValue): string | null {
    if (feature.type !== 'Limit') {
      return String(feature.value).toLowerCase() === 'true' ? '' : null;
    }

    const number = Number(feature.value);

    if (!Number.isFinite(number) || number === 0) {
      return null;
    }

    return number === -1 ? 'Unlimited' : String(number);
  }
}
