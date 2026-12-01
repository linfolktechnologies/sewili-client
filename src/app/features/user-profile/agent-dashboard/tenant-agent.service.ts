import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';

export interface TenantContext {
  agentId: number;
  agentName: string;
  domainVerified: boolean;
  /** Sewili's own agency, the only one that can make people videographers. */
  isPlatformAgency?: boolean;
  /** "standard" or "plus": the agency plan the team is sized by. */
  planTier?: string;
  /** "Standard Agent" or "Agent Plus". */
  planTierName?: string;
  /** Employees besides the founder the plan allows; null means no limit. */
  employeeLimit?: number | null;
  /** Active employees besides the founder. */
  activeEmployeeCount?: number;
  /** Invitations still open; they hold places too. */
  pendingInvitationCount?: number;
  isPrimaryAdmin: boolean;
  canApproveAdverts: boolean;
  assignableRoles: string[];
  employeeCount: number;
  advertCount: number;
  pendingAdvertCount: number;
}

export interface TenantEmployee {
  userId: number;
  userName: string;
  fullName: string;
  email: string;
  roles: string[];
  platformRoles: string[];
  isActive: boolean;
  accountDisabled: boolean;
  isPrimaryAdmin: boolean;
  /** Holds the VIDEOGRAPHER role. */
  isVideographer?: boolean;
  canApproveAdverts: boolean;
  canBeRemoved: boolean;
  canBeDisabled: boolean;
}

export interface TenantSeatPlan {
  role: string;
  name: string;
  tagline?: string | null;
  unitPrice: number;
  taxRatePercent: number;
  taxAmount: number;
  totalPrice: number;
  currency: string;
}

export interface SeatCheckout {
  seatId: number;
  checkoutUrl?: string | null;
  role: string;
  totalPrice: number;
  currency: string;
}

export interface TenantSeat {
  seatId: number;
  userId: number;
  userName: string;
  fullName: string;
  role: string;
  status: string;
  amountPaid: number;
  currency: string;
  createdOn: string;
  activatedOn?: string | null;
  releasedOn?: string | null;

  /** Paid up to. The next monthly charge lands on this date. */
  currentPeriodEnd?: string | null;
}

export interface AgentInvitation {
  invitationId: number;
  email: string;
  status: string;
  canApproveAdverts: boolean;
  expiresOn: string;
  createdOn: string;
  acceptedOn?: string | null;
  inviteUrl?: string | null;
}

/**
 * Adding and inviting are the same action to an administrator, so the API
 * decides which happened and says so here.
 */
export interface AddEmployeeResult {
  outcome: 'Added' | 'Invited' | string;
  employee?: TenantEmployee | null;
  invitation?: AgentInvitation | null;
  message: string;
}

export interface TenantAgentProfile {
  agentId: number;
  title?: string | null;
  name?: string | null;
  domainName?: string | null;
  description?: string | null;
  coverImage?: string | null;
  profileImage?: string | null;
  colorCode?: string | null;
  watermarkImage?: string | null;
  logoImage?: string | null;
  domainVerified: boolean;
  isActive: boolean;
}

/** Where domain verification stands for the agency. */
export interface DomainVerificationState {
  domainVerified: boolean;
  domainName?: string | null;

  /** True while a code has been sent and is still usable. */
  awaitingCode: boolean;

  sentTo?: string | null;
  sentOn?: string | null;
  expiresOn?: string | null;
  message: string;
}

/** An advert one reviewer has taken off the queue while they work on it. */
export interface TenantAdvertClaim {
  claimedByUserId: number;
  claimedByName: string;
  expiresOn: string;

  /** Held by this caller, so the card offers to hand it back rather than take it. */
  isMine: boolean;
}

export interface TenantAdvert {
  advertId: number;
  title: string;
  address?: string | null;
  coverImage?: string | null;
  statusName: string;
  status: number;
  isActive: boolean;
  minimumPrice: number;
  maximumPrice?: number | null;
  ownerName: string;
  ownerUserId: number;
  createdOn: string;
  applicationCount: number;
  inspectionCount: number;
  canDecide: boolean;

  /**
   * Why they may not decide on it, when they may not.
   *
   * Shown beside a lock on the card. A missing button explains nothing; "you
   * cannot review your own advert" tells somebody what to do about it.
   */
  lockReason?: string | null;

  /** The owner administers the agency, which is why an approver cannot touch it. */
  ownerIsAgencyAdmin?: boolean;

  /** Who is reviewing it now, if anybody. */
  claim?: TenantAdvertClaim | null;

  /**
   * The owner has deactivated their account, so the listing is hidden from
   * everyone until they come back or it is transferred to another member.
   */
  ownerDeactivated?: boolean;
}

/** A member a listing can be handed to: active in this agency, and not deactivated. */
export interface TenantAdvertOwner {
  userId: number;
  name: string;
  isActive: boolean;
  isDeactivated: boolean;
}

export interface AdvertPerformance {
  advertId: number;
  title: string;
  coverImage?: string | null;
  statusName: string;
  views: number;
  applications: number;
  inspections: number;
  createdOn: string;

  /** Times a buyer saved it, in the window. */
  saves: number;

  /** Across its whole life, from the live counter rather than the window. */
  lifetimeViews: number;

  isFeatured: boolean;
  featureType?: string | null;
}

/** An advert and which way it is moving. */
export interface TrendingAdvert {
  advertId: number;
  title: string;
  coverImage?: string | null;
  recentViews: number;
  earlierViews: number;

  /** Null where there is no baseline to compare against. */
  changePercent: number | null;
}

/** A promotion the agency is currently paying for. */
export interface PromotedAdvert {
  advertId: number;
  title: string;
  coverImage?: string | null;
  featureType: string;
  featuredUntil: string | null;
  daysRemaining: number;
  viewsWhilePromoted: number;
}

export interface TenantAnalytics {
  daysCovered: number;
  totalViews: number;
  totalApplications: number;
  totalInspections: number;
  activeAdverts: number;
  viewsPerApplication: number;
  viewsByDay: { date: string; value: number }[];
  statusBreakdown: { label: string; value: number }[];
  topAdverts: AdvertPerformance[];
  needsAttention: AdvertPerformance[];

  /** Views across every advert ever run, not just the window. */
  lifetimeViews: number;

  totalSaves: number;

  trending: TrendingAdvert[];
  promotions: PromotedAdvert[];

  /**
   * Whether the live counters answered. When they did not, the figures come
   * from what the worker has written and lag by up to a flush - worth saying
   * rather than hiding.
   */
  liveCountersAvailable: boolean;
}

/**
 * The agency's own administration, from the public site.
 *
 * Talks to the same endpoints the admin console does. Nothing here takes an
 * agency id: the API resolves the caller's own agency and refuses everything
 * else, so there is only ever one it could mean.
 */
@Injectable({ providedIn: 'root' })
export class TenantAgentService {
  private readonly http = inject(HttpClient);
  /**
   * The console is one screen and several services underneath, so each call
   * goes to the service that owns the data rather than through one API that
   * reaches across to all of them.
   *
   * They share the `tenant/` path and the same Tenant.Admin policy, and each
   * scopes its own queries to the caller's agency - so the boundary is drawn
   * once per service, next to the data it protects.
   */
  private readonly tenantUrl = `${environment.adminUrl}tenant/`;
  private readonly advertTenantUrl = `${environment.advertUrl}tenant/`;
  private readonly seatUrl = `${environment.paymentUrl}seats/`;

  getContext(): Observable<TenantContext | null> {
    return this.http.get<any>(`${this.tenantUrl}context`).pipe(map(this.content));
  }

  // ---------- people ----------

  getEmployees(): Observable<TenantEmployee[]> {
    return this.http.get<any>(`${this.tenantUrl}employees`).pipe(map((r) => this.content(r) ?? []));
  }

  /**
   * Gets someone into the agency, whether or not they already have an account.
   * The response says which of the two happened.
   */
  addEmployee(identifier: string, canApproveAdverts: boolean): Observable<AddEmployeeResult | null> {
    return this.http
      .post<any>(`${this.tenantUrl}employees/add`, {
        Identifier: identifier,
        Roles: [],
        CanApproveAdverts: canApproveAdverts
      })
      .pipe(map(this.content));
  }

  setState(userId: number, isActive: boolean): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}employees/state`, { UserId: userId, IsActive: isActive });
  }

  setApproval(userId: number, canApproveAdverts: boolean): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}employees/approval`, {
      UserId: userId,
      CanApproveAdverts: canApproveAdverts
    });
  }

  /** Sewili's own agency only; admin-api refuses any other. */
  setVideographer(userId: number, isVideographer: boolean): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}employees/videographer`, {
      UserId: userId,
      IsVideographer: isVideographer
    });
  }

  removeEmployee(userId: number): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}employees/remove`, { UserId: userId });
  }

  // ---------- invitations ----------

  getInvitations(): Observable<AgentInvitation[]> {
    return this.http.get<any>(`${this.tenantUrl}invitations`).pipe(map((r) => this.content(r) ?? []));
  }

  revokeInvitation(invitationId: number): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}invitations/revoke`, { InvitationId: invitationId });
  }

  // ---------- paid seats ----------

  /**
   * Brings roles into line with paid seats. Called on load rather than only
   * after returning from Stripe, so a payment that landed while the buyer had
   * closed the tab still takes effect the next time anyone looks.
   */
  syncSeats(): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}seats/sync`, {}).pipe(catchError(() => of(null)));
  }

  getSeats(): Observable<TenantSeat[]> {
    return this.http.get<any>(`${this.tenantUrl}seats`).pipe(map((r) => this.content(r) ?? []));
  }

  releaseSeat(seatId: number): Observable<unknown> {
    return this.http.post<any>(`${this.tenantUrl}seats/release`, { SeatId: seatId });
  }

  getPlans(): Observable<TenantSeatPlan[]> {
    return this.http.get<any>(`${this.seatUrl}plans`).pipe(map((r) => this.content(r) ?? []));
  }

  buySeat(userId: number, role: string): Observable<SeatCheckout | null> {
    return this.http
      .post<any>(`${this.seatUrl}checkout`, { UserId: userId, Role: role })
      .pipe(map(this.content));
  }

  /**
   * Settles a purchase from the page Stripe sends the buyer back to.
   *
   * The webhook is still what fulfils a seat, but it can be late, lost, or -
   * on a machine that is not reachable from the internet - never arrive at all.
   * Asking about the session the buyer just came back from means the page they
   * land on tells them the truth either way.
   */
  confirmSeat(seatId: number, sessionId: string | null): Observable<TenantSeat | null> {
    return this.http
      .post<any>(`${this.seatUrl}confirm`, { SeatId: seatId, SessionId: sessionId })
      .pipe(map(this.content));
  }

  // ---------- profile ----------

  getProfile(): Observable<TenantAgentProfile | null> {
    return this.http.get<any>(`${this.tenantUrl}profile`).pipe(map(this.content));
  }

  saveProfile(profile: Partial<TenantAgentProfile>): Observable<TenantAgentProfile | null> {
    return this.http
      .post<any>(`${this.tenantUrl}profile`, {
        Title: profile.title ?? null,
        Name: profile.name ?? null,
        DomainName: profile.domainName ?? null,
        Description: profile.description ?? null,
        CoverImage: profile.coverImage ?? null,
        ProfileImage: profile.profileImage ?? null,
        ColorCode: profile.colorCode ?? null,
        WatermarkImage: profile.watermarkImage ?? null,
        LogoImage: profile.logoImage ?? null
      })
      .pipe(map(this.content));
  }

  // ---------- domain verification ----------

  getDomainState(): Observable<DomainVerificationState | null> {
    return this.http.get<any>(`${this.tenantUrl}domain`).pipe(map(this.content));
  }

  /**
   * Emails a code to an address at the agency's own domain. The address is the
   * proof: anyone can type a domain into a profile, only someone with a mailbox
   * there can read what is sent to it.
   */
  startDomainVerification(workEmail: string): Observable<DomainVerificationState | null> {
    return this.http
      .post<any>(`${this.tenantUrl}domain/start`, { WorkEmail: workEmail })
      .pipe(map(this.content));
  }

  confirmDomainVerification(code: string): Observable<DomainVerificationState | null> {
    return this.http
      .post<any>(`${this.tenantUrl}domain/confirm`, { Code: code })
      .pipe(map(this.content));
  }

  // ---------- adverts ----------

  getAdverts(status?: string): Observable<TenantAdvert[]> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.http.get<any>(`${this.advertTenantUrl}adverts${query}`).pipe(map((r) => this.content(r) ?? []));
  }

  /**
   * Takes an advert to review, so nobody else starts on the same one.
   *
   * Refused wherever deciding would be refused - claiming is part of
   * reviewing, not a way around it.
   */
  claimAdvert(advertId: number): Observable<TenantAdvert | null> {
    return this.http
      .post<any>(`${this.advertTenantUrl}adverts/claim`, { AdvertId: advertId })
      .pipe(map(this.content));
  }

  /** Hands it back, so somebody else can pick it up before the hold lapses. */
  releaseAdvert(advertId: number): Observable<TenantAdvert | null> {
    return this.http
      .post<any>(`${this.advertTenantUrl}adverts/release`, { AdvertId: advertId })
      .pipe(map(this.content));
  }

  /**
   * Who a listing may be moved to.
   *
   * From admin-api rather than advert-api, unlike the rest of this section:
   * membership and deactivation are people questions, and admin-api is the
   * service that answers those for the agency.
   */
  getAdvertOwners(): Observable<TenantAdvertOwner[]> {
    return this.http
      .get<any>(`${this.tenantUrl}adverts/owners`)
      .pipe(map((r) => (this.content(r) ?? []).map((o: any) => ({
        userId: Number(o?.userId ?? o?.UserId ?? 0),
        name: String(o?.name ?? o?.Name ?? ''),
        isActive: (o?.isActive ?? o?.IsActive) !== false,
        isDeactivated: (o?.isDeactivated ?? o?.IsDeactivated) === true
      }))));
  }

  /**
   * Moves a listing to another member of the agency.
   *
   * The way a deactivated employee's listings come back into view without
   * them, and the same act for any listing an administrator wants handled by
   * somebody else. Answers with the moved row.
   */
  transferAdvert(advertId: number, toUserId: number): Observable<Partial<TenantAdvert> | null> {
    return this.http
      .post<any>(`${this.tenantUrl}adverts/transfer`, { AdvertId: advertId, ToUserId: toUserId })
      .pipe(map(this.content));
  }

  decide(advertId: number, action: 'Approved' | 'Rejected', reason?: string): Observable<unknown> {
    return this.http.post<any>(`${this.advertTenantUrl}adverts/decision`, {
      AdvertId: advertId,
      Action: action,
      Reason: reason ?? null
    });
  }

  // ---------- analytics ----------

  getAnalytics(days: number): Observable<TenantAnalytics | null> {
    return this.http.get<any>(`${this.advertTenantUrl}analytics?days=${days}`).pipe(map(this.content));
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
