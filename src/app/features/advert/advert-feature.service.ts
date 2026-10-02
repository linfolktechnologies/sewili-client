import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One promotion a seller can buy for a single advert. */
export interface AdvertFeatureOption {
  productCode: string;
  name: string;
  tagline: string | null;
  description: string | null;
  price: number;
  currency: string;

  /** How long the promotion runs once it starts. */
  runsForDays: number;

  isPopular: boolean;

  /** FeaturedBatch, Urgent, Spotlight or Showcase. Decided by the server. */
  featureType: string;
}

/** What an advert is carrying now, if anything. */
export interface AdvertFeatureState {
  advertId: number;
  isFeatured: boolean;
  featureType: string | null;
  featuredUntil: string | null;
}

/**
 * Promotions for a single advert.
 *
 * The options are a price list and are readable by anybody; what an advert
 * currently carries is not, and is scoped to its owner by the server.
 */
@Injectable({ providedIn: 'root' })
export class AdvertFeatureService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.advertUrl}adverts/features/`;

  /**
   * The promotions on offer.
   *
   * An empty list rather than an error: this is one optional step in the middle
   * of posting a property, and a price list that failed to load should not stop
   * somebody finishing their advert.
   */
  getOptions(): Observable<AdvertFeatureOption[]> {
    return this.http.get<any>(`${this.url}options`).pipe(
      map((response) => (response?.responseBody?.content ?? []) as AdvertFeatureOption[]),
      catchError(() => of([] as AdvertFeatureOption[]))
    );
  }

  /**
   * Spends one of the plan's free monthly promotions on an advert.
   *
   * Errors are passed on rather than swallowed: unlike the price list above,
   * this is something the person asked for, and a silent failure would look
   * like the advert had been promoted when it had not. A 402 is caught by the
   * error interceptor and turned into an upgrade prompt.
   */
  claimFree(advertId: number): Observable<any> {
    return this.http.post<any>(`${this.url}claimFree`, { AdvertId: advertId });
  }

  /**
   * Opens a Stripe checkout for a promotion and answers with the URL.
   *
   * Errors are not swallowed here, unlike the price list: somebody has pressed
   * a pay button and is waiting, so a failure has to be shown rather than
   * turned into an empty result.
   */
  startCheckout(advertId: number, productCode: string): Observable<string | null> {
    return this.http
      .post<any>(`${environment.paymentUrl}advertFeature/checkout`, {
        AdvertId: advertId,
        ProductCode: productCode
      })
      .pipe(map((response) => (response?.responseBody?.content?.url ?? null) as string | null));
  }

  /**
   * Settles a promotion on the way back from Stripe.
   *
   * The server asks Stripe whether the session was paid and, if it was,
   * applies the promotion - once, however many times this or the webhook
   * arrives. Without it the promotion waited for Stripe's webhook alone, which
   * a development machine never receives and which in production can run late
   * enough that the buyer comes back to a listing that is not promoted yet.
   *
   * Errors are passed on so the page can say so; "pending" is a normal answer
   * while a payment is still settling.
   */
  confirm(sessionId: string): Observable<{ status: string; featuredUntil?: string | null } | null> {
    return this.http
      .post<any>(`${environment.paymentUrl}advertFeature/confirm`, { SessionId: sessionId })
      .pipe(map((response) => response?.responseBody?.content ?? null));
  }

  getCurrent(advertId: number): Observable<AdvertFeatureState | null> {
    return this.http.get<any>(`${this.url}current?advertId=${advertId}`).pipe(
      map((response) => (response?.responseBody?.content ?? null) as AdvertFeatureState | null),
      catchError(() => of(null))
    );
  }
}
