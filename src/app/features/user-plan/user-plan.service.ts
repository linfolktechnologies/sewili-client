import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/** One way to buy the personal plan: the same thing, monthly or yearly. */
export interface UserPlan {
  productCode: string;
  name: string;
  tagline?: string | null;
  description?: string | null;
  role: string;

  /** Monthly or Yearly. */
  billingInterval: string;

  unitPrice: number;
  taxRatePercent: number;
  taxAmount: number;
  totalPrice: number;
  currency: string;

  /** What a yearly plan works out at per month, so the two compare directly. */
  equivalentMonthly: number;
  savingPercent: number;
  isPopular: boolean;
}

export interface UserSubscription {
  subscriptionId: number;
  productCode: string;
  role: string;
  billingInterval: string;
  status: string;
  isActive: boolean;
  amountPaid: number;
  currency: string;
  currentPeriodEnd?: string | null;

  /** Cancelled by the buyer: runs to currentPeriodEnd, then ends. */
  cancelAtPeriodEnd?: boolean;
  createdOn: string;

  /** Where the buyer was headed when the paywall stopped them. */
  returnPath?: string | null;
}

export interface UserPlanCheckout {
  subscriptionId: number;
  sessionId: string;
  checkoutUrl?: string | null;
  productCode: string;
  totalPrice: number;
  currency: string;
}

export interface MessagingAccess {
  canMessage: boolean;

  /**
   * Why they may: 'owner' for whoever posted the listing, 'plan' for a
   * personal subscription, 'agency' for somebody who works for one,
   * 'staff' for platform staff. Empty when they may not.
   */
  reason: string;

  tier?: string | null;
}

/**
 * The plan a private person buys for themselves.
 *
 * Not the agency plan, which is a different product for a different buyer -
 * see AgencyPlanService. This one is bought by somebody with no agency who
 * wants more of the site than a free account gives, and messaging a seller is
 * the first thing it unlocks.
 */
@Injectable({ providedIn: 'root' })
export class UserPlanService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.paymentUrl}userPlan/`;
  private readonly session = inject(SessionRefreshService);

  /**
   * The last answer to "may I message?", keyed by the listing it was asked
   * about - because the answer differs per listing: whoever posted an advert
   * may always reply about it, whether or not they are on a plan.
   *
   * Cleared on sign-out and after a payment lands, which are the two moments
   * every answer can change underneath us.
   */
  private readonly access = signal<Record<string, MessagingAccess>>({});

  getPlans(): Observable<UserPlan[]> {
    return this.http.get<any>(`${this.url}plans`).pipe(
      map((response) => this.content(response) ?? []),
      catchError(() => of([]))
    );
  }

  /**
   * Where this account stands. Null is the ordinary case - most people are on
   * no plan - so an error is treated as "none" rather than surfaced.
   */
  getMine(): Observable<UserSubscription | null> {
    return this.http.get<any>(`${this.url}mine`).pipe(
      map((response) => this.content(response)),
      catchError(() => of(null))
    );
  }

  /**
   * Whether this account may send a message.
   *
   * Answered by the server rather than read off the token: somebody who paid a
   * minute ago is not going to sign out and back in to use what they bought.
   * A failure resolves to "no", which shows the paywall rather than letting
   * somebody write a message the API will refuse.
   */
  getMessagingAccess(advertId?: number | null, force = false): Observable<MessagingAccess> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    // Not remembered, so the first check after signing in still asks.
    if (!this.session.looksSignedIn()) {
      return of({ canMessage: false, reason: '' } as MessagingAccess);
    }

    const key = advertId && advertId > 0 ? String(advertId) : 'any';
    const cached = this.access()[key];

    if (cached && !force) {
      return of(cached);
    }

    const params = advertId && advertId > 0 ? { params: { advertId: String(advertId) } } : {};

    return this.http.get<any>(`${this.url}messagingAccess`, params).pipe(
      map((response) => this.content(response) as MessagingAccess),
      map((value) => value ?? { canMessage: false, reason: '' }),
      tap((value) => this.remember(key, value)),
      catchError(() => {
        const denied: MessagingAccess = { canMessage: false, reason: '' };
        this.remember(key, denied);

        return of(denied);
      })
    );
  }

  /** After a payment lands, or after signing out. */
  forgetAccess(): void {
    this.access.set({});
  }

  private remember(key: string, value: MessagingAccess): void {
    this.access.update((current) => ({ ...current, [key]: value }));
  }

  /**
   * Starts checkout.
   *
   * returnPath is where they were trying to get to when the paywall stopped
   * them. It is stored against the subscription rather than carried through
   * Stripe, so what comes back cannot be edited into somewhere else.
   */
  checkout(productCode: string, returnPath?: string | null): Observable<UserPlanCheckout | null> {
    return this.http
      .post<any>(`${this.url}checkout`, { ProductCode: productCode, ReturnPath: returnPath ?? null })
      .pipe(map((response) => this.content(response)));
  }

  /**
   * Settles from the page Stripe returns to. The webhook is still what fulfils
   * the purchase; this stops the page showing an unpaid plan while the money
   * has plainly left.
   */
  confirm(subscriptionId: number, sessionId: string | null): Observable<UserSubscription | null> {
    return this.http
      .post<any>(`${this.url}confirm`, { SubscriptionId: subscriptionId, SessionId: sessionId })
      .pipe(
        map((response) => this.content(response)),
        tap(() => this.forgetAccess())
      );
  }

  /**
   * Stops the plan renewing. It runs to the end of the period already paid
   * for - messaging and everything else included - then ends.
   */
  cancel(): Observable<UserSubscription | null> {
    return this.http.post<any>(`${this.url}cancel`, {}).pipe(map((response) => this.content(response)));
  }

  /** Takes a cancellation back, while the paid period is still running. */
  resume(): Observable<UserSubscription | null> {
    return this.http.post<any>(`${this.url}resume`, {}).pipe(map((response) => this.content(response)));
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
