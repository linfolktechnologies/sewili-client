import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

/**
 * The policy names this client gates on.
 *
 * Names, not role lists. Who satisfies a policy is a set of rows an
 * administrator edits in the console, and copying that decision into a
 * TypeScript constant means writing it a second time in a second language,
 * where it goes stale the first time somebody changes it.
 */
export const POLICY = {
  /** The property register, and the menu item that reaches it. */
  propertiesBrowse: 'Properties.Browse',

  /** Writing to the person behind a listing. */
  messagingSend: 'Messaging.Send'
} as const;

/**
 * The feature codes this client asks about.
 *
 * Mirrors Features.cs on the server, and is the one place they are written on
 * this side. What each plan *grants* is not here - that is a table an
 * administrator edits, and copying the matrix into TypeScript would put the
 * pricing page a deployment behind the price list.
 */
export const FEATURE = {
  dashboardAccess: 'DASHBOARD_ACCESS',
  propertyHistory: 'PROPERTY_HISTORY',
  directMessages: 'DIRECT_MESSAGES',
  adViewStats: 'AD_VIEW_STATS',
  adAutoApprove: 'AD_AUTO_APPROVE',
  analyticsDashboard: 'ANALYTICS_DASHBOARD',
  marketInformation: 'MARKET_INFORMATION',
  savedSearches: 'SAVED_SEARCHES',
  employeeManagement: 'EMPLOYEE_MGMT',
  adTransfer: 'AD_TRANSFER',
  propertyManagementDashboard: 'PROPERTY_MGMT_DASHBOARD',
  imagesPerAd: 'IMAGES_PER_AD',
  adsPerMonth: 'ADS_PER_MONTH',
  featuredAdsPerMonth: 'FEATURED_ADS_PER_MONTH',
  seats: 'SEATS'
} as const;

/** A limit with this value has no ceiling. */
export const UNLIMITED = -1;

interface MyPermissions {
  roles: string[];
  isSuperUser: boolean;
  policies: string[];
  entities: Record<string, Record<string, string>>;
  features?: Record<string, string>;
  planCode?: string;
  agencyPlanCode?: string | null;
}

/**
 * What the signed-in person may do, asked once.
 *
 * A convenience for drawing a screen, never a substitute for the check. Every
 * endpoint authorizes itself: hiding a menu item is being tidy, and the route
 * guard that uses this is being tidy too - what actually stops somebody is the
 * API refusing them.
 *
 * Anonymous callers get a 401, which resolves to "nothing" rather than an
 * error. Not being signed in is the ordinary case on a public site, not a
 * fault worth surfacing.
 */
@Injectable({ providedIn: 'root' })
export class PermissionsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.userUrl}access/my-permissions`;
  private readonly session = inject(SessionRefreshService);

  private readonly held = signal<string[]>([]);
  private readonly loaded = signal(false);
  private readonly featureValues = signal<Record<string, string>>({});
  private readonly plan = signal<string>('');
  private readonly agencyPlan = signal<string | null>(null);

  /** Every policy the caller satisfies. Empty until the first load lands. */
  readonly policies = this.held.asReadonly();

  /** What the caller's plan includes, as feature code to raw value. */
  readonly features = this.featureValues.asReadonly();

  /** The plan those features came from, e.g. "PREMIUM". */
  readonly planCode = this.plan.asReadonly();

  /** The agency's plan, when the caller belongs to one. */
  readonly agencyPlanCode = this.agencyPlan.asReadonly();

  readonly isLoaded = this.loaded.asReadonly();

  private inFlight: Observable<string[]> | null = null;

  /**
   * Reads the caller's permissions, once.
   *
   * Shared rather than re-requested: the navbar, a guard and a page can all
   * ask at the same moment on the first navigation, and three identical
   * requests to answer one question is three chances to disagree.
   */
  load(force = false): Observable<string[]> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    // Nothing is recorded, so the first load after signing in still asks.
    if (!this.session.looksSignedIn()) {
      return of([] as string[]);
    }

    if (this.loaded() && !force) {
      return of(this.held());
    }

    if (this.inFlight && !force) {
      return this.inFlight;
    }

    // A lookup nobody is waiting on, so marked as one. Unmarked, a 401 here
    // ran the whole "session is dead" routine - refresh, wipe the shared
    // sign-in state, send the tab to /unauthorized - and wiping shared state
    // fires storage events, so every other open tab reloaded its permissions,
    // got the same 401 and did the same: production saw 54 of these and 28
    // refreshes in seven seconds from one person's tabs.
    //
    // Instead: one renewal and one retry, for the ordinary case of a token
    // that has just run out; past that, nothing - the menu shows no extras and
    // the next request somebody actually makes decides about the session.
    const optional = { headers: { 'x-optional-auth': '1' } };

    this.inFlight = this.http.get<any>(this.url, optional).pipe(
      catchError((error) => error?.status === 401
        ? this.session.refresh().pipe(
            switchMap((renewed) => renewed ? this.http.get<any>(this.url, optional) : throwError(() => error)))
        : throwError(() => error)),
      map((response) => {
        const content = (response?.responseBody?.content
          ?? response?.ResponseBody?.Content) as MyPermissions | null;

        // Set here rather than in the tap below, so a failed request leaves
        // the previous answer alone instead of blanking the plan.
        this.featureValues.set(content?.features ?? {});
        this.plan.set(content?.planCode ?? '');
        this.agencyPlan.set(content?.agencyPlanCode ?? null);

        return content?.policies ?? [];
      }),
      catchError(() => of([] as string[])),
      tap((policies) => {
        this.held.set(policies);
        this.loaded.set(true);
        this.inFlight = null;
      }),
      shareReplay(1)
    );

    return this.inFlight;
  }

  /** Whether the caller satisfies a policy, from what has already been read. */
  has(policy: string): boolean {
    return this.held().some((name) => name.toLowerCase() === policy.toLowerCase());
  }

  /** A signal for a template, so a menu item redraws when the answer arrives. */
  can(policy: string) {
    return computed(() => this.has(policy));
  }

  /** Reads if it has to, then answers. For a guard, which cannot wait on a signal. */
  check(policy: string): Observable<boolean> {
    return this.load().pipe(map(() => this.has(policy)));
  }

  /**
   * Whether the plan carries a feature, from what has already been read.
   *
   * UI hinting only. The endpoint checks the same thing and refuses on its own;
   * this is what stops the site offering a button that answers with a price.
   */
  hasFeature(code: string): boolean {
    const value = this.featureValues()[code];
    return typeof value === 'string' && value.toLowerCase() === 'true';
  }

  /**
   * The ceiling on a limit, or 0 when the plan does not carry it.
   *
   * Zero rather than undefined, so a caller cannot accidentally read "no
   * answer yet" as "no restriction". Compare against UNLIMITED for no ceiling.
   */
  limit(code: string): number {
    const value = Number(this.featureValues()[code]);
    return Number.isFinite(value) ? value : 0;
  }

  /** A signal for a template, so a panel redraws when the plan arrives. */
  canUse(code: string) {
    return computed(() => this.hasFeature(code));
  }

  /** Reads if it has to, then answers. For a guard, which cannot wait on a signal. */
  checkFeature(code: string): Observable<boolean> {
    return this.load().pipe(map(() => this.hasFeature(code)));
  }

  /** After signing in or out, and after a plan is bought. */
  forget(): void {
    this.held.set([]);
    this.featureValues.set({});
    this.plan.set('');
    this.agencyPlan.set(null);
    this.loaded.set(false);
    this.inFlight = null;
  }
}
