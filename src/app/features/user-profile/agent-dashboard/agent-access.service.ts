import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { SessionRefreshService } from '../../../core/auth/session-refresh.service';

/** Whether this account can open the agency console, and whether it is open now. */
export interface AgentAccessStatus {
  scope: string;

  /** The password was confirmed recently and the console is open. */
  isElevated: boolean;

  expiresOn?: string | null;

  /** They are in an agency at all. Without this the section is not offered. */
  belongsToAgency: boolean;

  agentName?: string | null;

  /**
   * The agency is a real one rather than the bookkeeping row every private
   * seller gets. A seller has nothing to administer.
   */
  isAgency: boolean;

  /** They founded the agency they belong to. */
  isPrimaryUser: boolean;

  /**
   * Whether this session carries the role, which is what every endpoint behind
   * the console authorizes against.
   */
  isTenantAdmin: boolean;

  /**
   * They may decide on their agency's adverts. Enough on its own to reach the
   * console: an approver administers part of the agency without administering
   * the agency.
   */
  canApproveAdverts: boolean;

  /**
   * The account has the role but the session does not. Roles are captured at
   * sign-in, so one granted since then is on record and not in hand - and
   * signing in again is the only thing that fixes it.
   */
  roleNeedsNewSession: boolean;

  /** All of the above that matter. What the section is shown for. */
  canEnter: boolean;

  /** The agency has been paid for. Held against the agency, not the person. */
  planActive?: boolean;

  /**
   * Entitled by role, but the agency has no plan.
   *
   * Creating an agency is free now; administering it is what costs. The menu
   * still shows the console for somebody whose role entitles them to it and
   * sends them to the price list, rather than hiding a door they may open by
   * paying - and the API refuses the elevation regardless of what the menu did.
   */
  requiresPlan?: boolean;

  /**
   * The agency whose identity this person carries on their own profile.
   *
   * Only ever a verified one, and only ever one of them. Somebody may work for
   * several agencies - people do trade for more than one - but an unverified
   * agency putting its logo and cover on a stranger's profile is a claim
   * nobody checked, which is the whole difference verification makes.
   *
   * Null for a private seller, and for an employee of an agency that has not
   * verified its domain yet.
   */
  employer?: AgentEmployer | null;

  /** How many real agencies they work for, verified or not. */
  agencyCount?: number;

  /**
   * The agency this account administers, verified or not.
   *
   * Separate from employer.agentId, which is only ever the verified one:
   * verification decides whose branding a profile may wear, not which agency's
   * work this person is allowed to see. Anything comparing a person against an
   * agency's own advert wants this one.
   */
  agentId?: number | null;
}

/** The branding an employee's profile borrows from their agency. */
export interface AgentEmployer {
  agentId: number;
  name: string | null;
  logoImage: string | null;
  coverImage: string | null;
  profileImage: string | null;
  colorCode: string | null;
  canApproveAdverts: boolean;
  isPrimaryAdmin: boolean;
}

/**
 * The gate in front of the agency console.
 *
 * Being signed in is not the same as being present: a session lasts hours and
 * survives walking away from the desk, while administering an agency - adding
 * people, approving adverts, spending money - should need somebody who is there
 * now. Confirming the password again is the whole of it.
 *
 * The elevation is held server side against the account, so this service only
 * reports and requests it. Nothing here decides whether the console opens; the
 * API refuses on its own, and would refuse a caller who skipped this entirely.
 */
@Injectable({ providedIn: 'root' })
export class AgentAccessService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.userUrl}stepUp/`;
  private readonly session = inject(SessionRefreshService);

  readonly status = signal<AgentAccessStatus | null>(null);

  readonly canEnter = computed(() => this.status()?.canEnter === true);
  readonly isElevated = computed(() => this.status()?.isElevated === true);
  readonly agentName = computed(() => this.status()?.agentName ?? '');

  /** The verified agency this person works for, if there is one. */
  readonly employer = computed(() => this.status()?.employer ?? null);

  /** Whether the profile should wear an agency's colours at all. */
  readonly hasEmployer = computed(() => !!this.status()?.employer);

  /** They work somewhere else as well, so the profile should not imply otherwise. */
  readonly worksElsewhereToo = computed(() => (this.status()?.agencyCount ?? 0) > 1);

  /** The console is theirs by role but not yet paid for. */
  readonly requiresPlan = computed(() => this.status()?.requiresPlan === true);

  refresh(): Observable<AgentAccessStatus | null> {
    // Signed-in-only endpoint. Not asked for a visitor: the answer is always
    // 401, which the browser prints as a red error on every public page, and
    // the result below is exactly what the failure path already returns.
    if (!this.session.looksSignedIn()) {
      this.status.set(null);
      return of(null);
    }

    return this.http.get<any>(`${this.baseUrl}status`).pipe(
      map((response) => (response?.responseBody?.content as AgentAccessStatus) ?? null),
      tap((status) => this.status.set(status)),
      catchError(() => {
        // A signed-out or errored check means no access, which is the safe
        // reading and keeps the section hidden rather than half-rendered.
        this.status.set(null);
        return of(null);
      })
    );
  }

  /**
   * Confirms the password. The observable errors on a wrong one, so the caller
   * can say so without having to inspect a success payload.
   */
  confirm(password: string): Observable<AgentAccessStatus | null> {
    return this.http.post<any>(`${this.baseUrl}verify`, { Password: password }).pipe(
      map((response) => (response?.responseBody?.content as AgentAccessStatus) ?? null),
      tap(() => this.refresh().subscribe())
    );
  }

  /** Ends the elevated window deliberately, rather than waiting for it to lapse. */
  end(): Observable<unknown> {
    return this.http.post<any>(`${this.baseUrl}end`, {}).pipe(
      tap(() => this.refresh().subscribe()),
      catchError(() => of(null))
    );
  }

  /** How long is left, for a countdown that tells the user where they stand. */
  minutesRemaining(): number {
    const expires = this.status()?.expiresOn;

    if (!expires) {
      return 0;
    }

    const remaining = new Date(expires).getTime() - Date.now();
    return remaining <= 0 ? 0 : Math.ceil(remaining / 60000);
  }
}
