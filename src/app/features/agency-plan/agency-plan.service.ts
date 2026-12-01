import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** One way to buy an agency: a tier (Standard Agent or Agent Plus), monthly or yearly. */
export interface AgentPlan {
  productCode: string;
  /** "standard" or "plus". */
  tier: string;
  /** "Standard Agent" or "Agent Plus". */
  tierName: string;
  /** Employees besides the founder; null means no limit. */
  employeeLimit?: number | null;
  name: string;
  tagline?: string | null;
  description?: string | null;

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

export interface AgentSubscription {
  subscriptionId: number;
  productCode: string;
  tier?: string;
  tierName?: string;
  employeeLimit?: number | null;
  billingInterval: string;
  status: string;
  isActive: boolean;

  /** Paid for, with no agency described yet. */
  awaitingAgencyDetails: boolean;

  agentId?: number | null;
  agentName?: string | null;
  amountPaid: number;
  currency: string;
  currentPeriodEnd?: string | null;

  /** Cancelled by the buyer: runs to currentPeriodEnd, then ends. */
  cancelAtPeriodEnd?: boolean;
  createdOn: string;
}

export interface AgentCheckout {
  subscriptionId: number;
  sessionId: string;
  checkoutUrl?: string | null;
  productCode: string;
  totalPrice: number;
  currency: string;
}

/**
 * Buying the right to run an agency.
 *
 * Separate from seats, which are paid tiers for individual staff. This buys the
 * agency itself, so a one-person agency pays once.
 */
@Injectable({ providedIn: 'root' })
export class AgencyPlanService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.paymentUrl}agentPlan/`;

  getPlans(): Observable<AgentPlan[]> {
    return this.http.get<any>(`${this.url}plans`).pipe(map((r) => this.content(r) ?? []));
  }

  /**
   * Where this account stands. Null is the ordinary case - most people are not
   * buying an agency - so an error is treated as "none" rather than surfaced.
   */
  getMine(): Observable<AgentSubscription | null> {
    return this.http.get<any>(`${this.url}mine`).pipe(
      map(this.content),
      catchError(() => of(null))
    );
  }

  checkout(productCode: string): Observable<AgentCheckout | null> {
    return this.http
      .post<any>(`${this.url}checkout`, { ProductCode: productCode })
      .pipe(map(this.content));
  }

  /**
   * Settles from the page Stripe returns to. The webhook is still what fulfils
   * the purchase; this stops the page showing an unpaid plan while the money
   * has plainly left.
   */
  confirm(subscriptionId: number, sessionId: string | null): Observable<AgentSubscription | null> {
    return this.http
      .post<any>(`${this.url}confirm`, { SubscriptionId: subscriptionId, SessionId: sessionId })
      .pipe(map(this.content));
  }

  /**
   * Stops the agency plan renewing. It runs to the end of the period already
   * paid for, then ends; the API decides whose plan it is from the session.
   */
  cancel(): Observable<AgentSubscription | null> {
    return this.http.post<any>(`${this.url}cancel`, {}).pipe(map(this.content));
  }

  /** Takes a cancellation back, while the paid period is still running. */
  resume(): Observable<AgentSubscription | null> {
    return this.http.post<any>(`${this.url}resume`, {}).pipe(map(this.content));
  }

  /**
   * Moves the running plan to another tier or billing period. Up to Agent
   * Plus is charged the difference at once; down to Standard Agent is refused
   * while the team is bigger than it allows.
   */
  change(productCode: string): Observable<AgentSubscription | null> {
    return this.http.post<any>(`${this.url}change`, { ProductCode: productCode }).pipe(map(this.content));
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
