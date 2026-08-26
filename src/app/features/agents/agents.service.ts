import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

/** An agency's rating, and the two halves it is built from. */
export interface AgentScore {
  /** Out of five. Null when nobody has reviewed anything yet. */
  stars: number | null;

  /** The agency's own reviews - half the score. */
  agencyStars: number | null;
  agencyReviewCount: number;

  /** Its people's reviews, averaged across the people - the other half. */
  staffStars: number | null;
  staffReviewCount: number;

  ratedStaffCount: number;
  totalReviewCount: number;
}

export interface AgentSummary {
  agentCode: string;
  name: string;
  title?: string | null;
  description?: string | null;
  logoImage?: string | null;
  coverImage?: string | null;
  colorCode?: string | null;
  domainVerified: boolean;
  domainName?: string | null;
  employeeCount: number;
  liveListings: number;
  areas: string[];
  score: AgentScore;
  createdOn: string;
}

export interface AgentStaff {
  userName: string;
  fullName: string;
  profileImage?: string | null;
  job?: string | null;
  isPrincipal: boolean;
  liveListings: number;
  stars: number | null;
  reviewCount: number;
}

export interface AgentReview {
  id: number;
  rating: number;
  title?: string | null;
  comment?: string | null;
  isVerified: boolean;
  createdOn: string;
  reviewerName: string;
  reviewerImage?: string | null;
  reviewerUserName?: string | null;

  /** Set when the review is of one person rather than of the firm. */
  aboutUserName?: string | null;
  aboutFullName?: string | null;

  isMine: boolean;
}

/**
 * Whether the caller may write a review here, and if not, why.
 *
 * Answered by the server rather than worked out on the page. Somebody who
 * works for an agency may not review one, and that fact lives in a membership
 * table the browser cannot see - guessing at it would draw a button that the
 * API is going to refuse, which is the worst moment to find out.
 */
export interface ReviewEligibility {
  canReview: boolean;

  /** 'signedOut' | 'agencyStaff' | 'self' | 'alreadyReviewed' | ''. */
  reason: string;

  existingReviewId?: number | null;

  /** What they wrote last time, so the form opens filled in rather than blank. */
  existingRating?: number | null;
  existingTitle?: string | null;
  existingComment?: string | null;
}

export interface AgentProfile {
  agency: AgentSummary;
  staff: AgentStaff[];
  reviews: AgentReview[];
  eligibility: ReviewEligibility;
}

export interface AgentReviewPage {
  reviews: AgentReview[];

  /** The average across every review, not across this page. */
  stars: number | null;
  totalRecords: number;
  pageNo: number;
  pageSize: number;
  totalPages: number;
  eligibility: ReviewEligibility;
}

/** One of the agency's listings, as a card draws it. */
export interface AgentListing {
  id: number;

  /** The public identifier the card links by. Empty falls back to the id. */
  advertCode: string;

  title: string;
  coverImage: string | null;
  advertType: string;
  propertyType: string;
  price: number;
  maxPrice: number | null;
  suburb: string | null;
  stateOrProvince: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  isFeatured: boolean;

  /** 'Sold' or 'Rented' once the deal is done, null while it is available. */
  closedAs: string | null;

  closedOn: string | null;
  createdOn: string;
  daysAdvertised: number;
}

/** How many listings sit in each bucket, over everything rather than a page. */
export interface AgentListingCounts {
  all: number;
  live: number;
  forSale: number;
  forRent: number;
  closed: number;
}

export interface AgentListingPage {
  listings: AgentListing[];
  totalRecords: number;
  pageNo: number;
  pageSize: number;
  totalPages: number;
  counts: AgentListingCounts;
}

export interface AgentSearchResult {
  agencies: AgentSummary[];
  totalRecords: number;
  pageNo: number;
  pageSize: number;
  totalPages: number;
}

export interface AgentSearchQuery {
  query?: string | null;
  area?: string | null;
  verifiedOnly?: boolean | null;
  minimumStars?: number | null;
  sortBy?: string | null;
  pageNo?: number;
  pageSize?: number;
}

export interface SaveReviewRequest {
  agentCode?: string | null;
  revieweeUserName?: string | null;
  rating: number;
  title?: string | null;
  comment?: string | null;
}

/**
 * The agency directory.
 *
 * Everything here is public - what an agency published by being one. Contact
 * details are deliberately absent: reaching an agency happens through one of
 * its listings, where revealing a number is the seller's own decision.
 */
@Injectable({ providedIn: 'root' })
export class AgentsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.userUrl}agents/`;

  search(query: AgentSearchQuery): Observable<AgentSearchResult> {
    let params = new HttpParams();

    const add = (key: string, value: unknown) => {
      if (value !== null && value !== undefined && String(value).length > 0) {
        params = params.set(key, String(value));
      }
    };

    add('query', query.query);
    add('area', query.area);
    add('verifiedOnly', query.verifiedOnly === true ? 'true' : null);
    add('minimumStars', query.minimumStars);
    add('sortBy', query.sortBy);
    add('pageNo', query.pageNo ?? 1);
    add('pageSize', query.pageSize ?? 12);

    return this.http.get<any>(`${this.url}search`, { params }).pipe(
      map((response) => this.content(response) as AgentSearchResult),
      map((value) => value ?? this.emptyResult()),
      catchError(() => of(this.emptyResult()))
    );
  }

  /** Every area any listed agency works in, for the filter. */
  areas(): Observable<string[]> {
    return this.http.get<any>(`${this.url}areas`).pipe(
      map((response) => (this.content(response) as string[]) ?? []),
      catchError(() => of([]))
    );
  }

  /** Null rather than an error for a code nobody has: the page says so itself. */
  detail(agentCode: string): Observable<AgentProfile | null> {
    return this.http.get<any>(`${this.url}detail/${encodeURIComponent(agentCode)}`).pipe(
      map((response) => this.content(response) as AgentProfile),
      catchError(() => of(null))
    );
  }

  reviews(agentCode: string, pageNo = 1, pageSize = 20): Observable<AgentReviewPage | null> {
    const params = new HttpParams().set('pageNo', pageNo).set('pageSize', pageSize);

    return this.http
      .get<any>(`${this.url}detail/${encodeURIComponent(agentCode)}/reviews`, { params })
      .pipe(
        map((response) => this.content(response) as AgentReviewPage),
        catchError(() => of(null))
      );
  }

  /**
   * What the agency has on the market.
   *
   * Its people's listings. `filter` is 'live', 'sale', 'rent', 'closed' or
   * 'all'; live by default, because somebody on this tab is looking for
   * something to view rather than for the record of past deals.
   */
  listings(
    agentCode: string,
    filter = 'live',
    pageNo = 1,
    pageSize = 12
  ): Observable<AgentListingPage | null> {
    const params = new HttpParams()
      .set('filter', filter)
      .set('pageNo', pageNo)
      .set('pageSize', pageSize);

    return this.http
      .get<any>(`${this.url}detail/${encodeURIComponent(agentCode)}/listings`, { params })
      .pipe(
        map((response) => this.content(response) as AgentListingPage),
        catchError(() => of(null))
      );
  }

  staffReviews(userName: string, pageNo = 1, pageSize = 20): Observable<AgentReviewPage | null> {
    const params = new HttpParams().set('pageNo', pageNo).set('pageSize', pageSize);

    return this.http
      .get<any>(`${this.url}staff/${encodeURIComponent(userName)}/reviews`, { params })
      .pipe(
        map((response) => this.content(response) as AgentReviewPage),
        catchError(() => of(null))
      );
  }

  /**
   * Posts a review, or replaces the caller's existing one.
   *
   * Errors are not swallowed here. Everything else in this service reads, and
   * a failed read can fall back to nothing; a failed write is something the
   * person needs told about, in the words the server used.
   */
  save(request: SaveReviewRequest): Observable<{ id: number }> {
    return this.http.post<any>(`${this.url}reviews`, {
      AgentCode: request.agentCode ?? null,
      RevieweeUserName: request.revieweeUserName ?? null,
      Rating: request.rating,
      Title: request.title ?? null,
      Comment: request.comment ?? null
    }).pipe(map((response) => this.content(response)));
  }

  withdraw(id: number): Observable<boolean> {
    return this.http.delete<any>(`${this.url}reviews/${id}`).pipe(
      map(() => true),
      catchError(() => of(false))
    );
  }

  private emptyResult(): AgentSearchResult {
    return { agencies: [], totalRecords: 0, pageNo: 1, pageSize: 12, totalPages: 0 };
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
