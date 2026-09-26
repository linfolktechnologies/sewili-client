import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AgentReview, AgentReviewPage, AgentScore, ReviewEligibility } from '../agents/agents.service';

/** The trades firm behind a worker, when they work for one. */
export interface TradeCompany {
  agentCode: string;
  name: string;
  logoImage?: string | null;
  colorCode?: string | null;
  domainVerified: boolean;
  workerCount: number;
}

/** One trade somebody practises. */
export interface TradeSkill {
  trade: number;
  name: string;
  isPrimary: boolean;
  note?: string | null;
}

/**
 * One tradesperson, as a card draws them.
 *
 * Deliberately the same shape as an agency summary where the two overlap, so
 * the star rating and the brand strip are the same components doing the same
 * job. A card never carries a telephone number - that is fetched one at a
 * time, by somebody who asked, through `contact()`.
 */
export interface TradeSummary {
  tradeCode: string;
  userName?: string | null;
  fullName: string;
  headline?: string | null;
  about?: string | null;
  profileImage?: string | null;
  coverImage?: string | null;

  primaryTrade: number;
  primaryTradeName: string;
  trades: TradeSkill[];

  areas: string[];
  baseCity?: string | null;
  baseDistrict?: string | null;
  travelRadiusKm?: number | null;

  yearsExperience?: number | null;
  hourlyRate?: number | null;
  isAvailable: boolean;
  isVerified: boolean;

  /** 0 NotSubmitted, 1 Pending, 2 Verified, 3 Rejected. */
  verificationStatus: TradeVerificationStatus;

  currentOccupation?: string | null;

  /** Null for somebody working on their own account. */
  company?: TradeCompany | null;

  /** The last couple of digits. Never the number. */
  phoneHint?: string | null;

  score: AgentScore;
  createdOn: string;
}

/**
 * One uploaded proof, as its owner and a reviewer see it.
 *
 * Never present in a public payload. The server leaves the whole verification
 * object off for anybody who is not the owner or staff.
 */
export interface TradeVerificationDocument {
  id: number;
  trade?: number | null;
  tradeName?: string | null;
  title: string;
  fileName?: string | null;
  url?: string | null;
  uploadedOn: string;
}

/** 0 NotSubmitted, 1 Pending, 2 Verified, 3 Rejected. */
export type TradeVerificationStatus = 0 | 1 | 2 | 3;

export interface TradeVerification {
  status: TradeVerificationStatus;
  statusName: string;
  submittedOn?: string | null;
  reviewedOn?: string | null;

  /** Why it was refused, or a note from whoever approved it. Shown to them. */
  notes?: string | null;
  documents: TradeVerificationDocument[];
}

/** One document being offered. The file is uploaded first; only its key travels here. */
export interface SaveTradeDocument {
  /** Set to keep an existing one; absent for a new upload. */
  id?: number | null;
  trade?: number | null;
  title?: string | null;
  fileLocation?: string | null;
  fileName?: string | null;
}

/** What media-api returns from its document route. */
export interface UploadedDocument {
  url: string;
  relativeUrl: string;
  fileName: string;
}

/** A trade, and how many listed people do it - for the filter. */
export interface TradeCategoryCount {
  trade: number;
  name: string;
  count: number;
}

/**
 * Whether the telephone number can be asked for.
 *
 * Answered by the server, never worked out here. Two different things grant it
 * - a paid plan, or managing a tenancy - and only one of them is visible to
 * the browser. Drawing an enabled button the API then refuses is the worst
 * moment for somebody to find out.
 */
export interface TradeContactAccess {
  canView: boolean;

  /** 'signedOut' | 'needsPlan' | 'self' | ''. */
  reason: string;
  phoneHint?: string | null;
}

export interface TradeContact {
  tradeCode: string;
  phone?: string | null;
  alternatePhone?: string | null;
  fullName: string;
}

export interface TradeProfileDetail {
  worker: TradeSummary;
  reviews: AgentReview[];
  eligibility: ReviewEligibility;
  contact: TradeContactAccess;
  isMine: boolean;
  colleagues: TradeSummary[];

  /**
   * The verification state and the documents behind it.
   *
   * Absent for anybody who is not the owner or staff - the server omits it
   * rather than emptying it, so its presence is itself the answer to "am I
   * allowed to see this".
   */
  verification?: TradeVerification | null;
}

export interface TradeSearchResult {
  workers: TradeSummary[];
  totalRecords: number;
  pageNo: number;
  pageSize: number;
  totalPages: number;
}

export interface TradeSearchQuery {
  query?: string | null;
  trade?: number | null;
  area?: string | null;
  district?: string | null;
  availableOnly?: boolean | null;
  verifiedOnly?: boolean | null;
  minimumStars?: number | null;
  maxHourlyRate?: number | null;
  sortBy?: string | null;
  pageNo?: number;
  pageSize?: number;
}

export interface SaveTradeProfile {
  headline?: string | null;
  about?: string | null;
  trades: number[];
  areas: string[];
  baseCity?: string | null;
  baseDistrict?: string | null;
  travelRadiusKm?: number | null;
  yearsExperience?: number | null;
  hourlyRate?: number | null;
  isAvailable: boolean;

  /** A plain date, "1988-04-17". The server turns it into a UTC instant. */
  dateOfBirth?: string | null;
  currentOccupation?: string | null;

  /** Left out on an edit means "leave the stored number alone". */
  phone?: string | null;
  alternatePhone?: string | null;

  profileImage?: string | null;
  coverImage?: string | null;
  companyAgentCode?: string | null;

  /**
   * The proof being offered.
   *
   * Left out means "leave what is there" - the same rule the phone number
   * follows, so saving a headline cannot withdraw a certificate. An empty
   * array is a different, deliberate act and does remove them.
   */
  documents?: SaveTradeDocument[] | null;
}

/** One tradesperson waiting to be checked, as the review queue lists them. */
export interface TradeVerificationReview {
  tradeCode: string;
  userId: number;
  fullName: string;
  userName?: string | null;
  email?: string | null;
  headline?: string | null;
  currentOccupation?: string | null;
  dateOfBirth?: string | null;
  yearsExperience?: number | null;
  baseCity?: string | null;
  trades: TradeSkill[];
  verification: TradeVerification;
  companyName?: string | null;
}

/**
 * Where the trades section should send this visitor.
 *
 * One call, because the answer decides which page is drawn: a tradesperson
 * goes to their own profile, everybody else to the search, and somebody signed
 * out to the trades sign-in. Deciding that from separate "am I signed in" and
 * "have I a profile" requests means a visible flash of the wrong page.
 */
export interface TradeLanding {
  isSignedIn: boolean;
  isWorker: boolean;
  tradeCode?: string | null;
  isActive: boolean;
  canRegister: boolean;
}

/**
 * The trades directory.
 *
 * Everything here is public except the telephone number, which is encrypted at
 * rest and revealed one at a time to a caller the server has checked. Reads
 * fall back to empty rather than throwing - a directory that cannot reach the
 * API should say "nothing found", not break the page - while writes surface
 * their error, because somebody who just filled in a form needs telling.
 */
@Injectable({ providedIn: 'root' })
export class TradesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.userUrl}trades/`;

  search(query: TradeSearchQuery): Observable<TradeSearchResult> {
    let params = new HttpParams();

    const add = (key: string, value: unknown) => {
      if (value !== null && value !== undefined && String(value).length > 0) {
        params = params.set(key, String(value));
      }
    };

    add('query', query.query);
    add('trade', query.trade);
    add('area', query.area);
    add('district', query.district);
    add('availableOnly', query.availableOnly === false ? 'false' : null);
    add('verifiedOnly', query.verifiedOnly === true ? 'true' : null);
    add('minimumStars', query.minimumStars);
    add('maxHourlyRate', query.maxHourlyRate);
    add('sortBy', query.sortBy);
    add('pageNo', query.pageNo ?? 1);
    add('pageSize', query.pageSize ?? 12);

    return this.http.get<any>(`${this.url}search`, { params }).pipe(
      map((response) => this.content(response) as TradeSearchResult),
      map((value) => value ?? this.emptyResult()),
      catchError(() => of(this.emptyResult()))
    );
  }

  categories(): Observable<TradeCategoryCount[]> {
    return this.http.get<any>(`${this.url}categories`).pipe(
      map((response) => (this.content(response) as TradeCategoryCount[]) ?? []),
      catchError(() => of([]))
    );
  }

  areas(): Observable<string[]> {
    return this.http.get<any>(`${this.url}areas`).pipe(
      map((response) => (this.content(response) as string[]) ?? []),
      catchError(() => of([]))
    );
  }

  /** Null rather than an error for a code nobody has: the page says so itself. */
  detail(tradeCode: string): Observable<TradeProfileDetail | null> {
    return this.http.get<any>(`${this.url}detail/${encodeURIComponent(tradeCode)}`).pipe(
      map((response) => this.content(response) as TradeProfileDetail),
      catchError(() => of(null))
    );
  }

  reviews(tradeCode: string, pageNo = 1, pageSize = 20): Observable<AgentReviewPage | null> {
    const params = new HttpParams().set('pageNo', pageNo).set('pageSize', pageSize);

    return this.http
      .get<any>(`${this.url}detail/${encodeURIComponent(tradeCode)}/reviews`, { params })
      .pipe(
        map((response) => this.content(response) as AgentReviewPage),
        catchError(() => of(null))
      );
  }

  /**
   * The telephone number.
   *
   * Errors are not swallowed. A refusal carries the reason the page has to
   * print - "sign in", "this needs Premium" - and turning that into a silent
   * null would leave somebody looking at a button that does nothing.
   */
  contact(tradeCode: string): Observable<TradeContact> {
    return this.http
      .get<any>(`${this.url}detail/${encodeURIComponent(tradeCode)}/contact`)
      .pipe(map((response) => this.content(response) as TradeContact));
  }

  landing(): Observable<TradeLanding> {
    return this.http.get<any>(`${this.url}landing`).pipe(
      map((response) => this.content(response) as TradeLanding),
      map((value) => value ?? this.signedOut()),
      catchError(() => of(this.signedOut()))
    );
  }

  mine(): Observable<{ profile: TradeProfileDetail | null; contact: TradeContact | null }> {
    return this.http.get<any>(`${this.url}me`).pipe(
      map((response) => this.content(response) ?? { profile: null, contact: null }),
      catchError(() => of({ profile: null, contact: null }))
    );
  }

  save(request: SaveTradeProfile): Observable<{ tradeCode: string }> {
    return this.http
      .post<any>(`${this.url}me`, request)
      .pipe(map((response) => this.content(response)));
  }

  /**
   * Uploads a document and returns where it was stored.
   *
   * media-api's document route, never the image one: that route runs
   * ImageMagick over everything it is handed and fails outright on a PDF - and
   * this route is the one that encrypts what it stores.
   *
   * Errors are not swallowed. Somebody who just chose a file needs telling
   * that it did not go, in the server's own words.
   */
  uploadDocument(file: { base64: string; fileName: string; title?: string }): Observable<UploadedDocument> {
    return this.http
      .post<any>(`${environment.mediaUrl}Images/UploadDocument`, {
        File: file.base64,
        FileName: file.fileName,
        Title: file.title ?? file.fileName,
        Description: 'trade-verification'
      })
      .pipe(
        map((response) => {
          const content = this.content(response);

          // This endpoint answers 200 with isSuccessful false for a refusal -
          // the wrong type, too large - so the body decides, not the status.
          if (!content) {
            throw new Error(
              response?.responseBody?.description || 'That file could not be uploaded.'
            );
          }

          return content as UploadedDocument;
        })
      );
  }

  /** Everybody waiting to be checked, oldest first. Staff only. */
  pendingVerifications(take = 50): Observable<TradeVerificationReview[]> {
    const params = new HttpParams().set('take', take);

    return this.http.get<any>(`${this.url}verification/pending`, { params }).pipe(
      map((response) => (this.content(response) as TradeVerificationReview[]) ?? []),
      catchError(() => of([]))
    );
  }

  /** A reviewer's decision. Errors surface: a refused refusal needs saying. */
  reviewVerification(tradeCode: string, approve: boolean, notes?: string | null): Observable<boolean> {
    return this.http
      .post<any>(`${this.url}verification/review`, { tradeCode, approve, notes: notes ?? null })
      .pipe(map(() => true));
  }

  setListed(listed: boolean): Observable<boolean> {
    return this.http.post<any>(`${this.url}me/listed`, { listed }).pipe(
      map(() => true),
      catchError(() => of(false))
    );
  }

  private emptyResult(): TradeSearchResult {
    return { workers: [], totalRecords: 0, pageNo: 1, pageSize: 12, totalPages: 0 };
  }

  private signedOut(): TradeLanding {
    return { isSignedIn: false, isWorker: false, isActive: false, canRegister: false };
  }

  private content = (response: any): any =>
    response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;
}
