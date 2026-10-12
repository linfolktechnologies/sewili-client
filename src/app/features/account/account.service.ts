import { HttpClient, HttpHeaders, HttpResponse } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { blobErrorMessage, saveDownload } from '../../shared/common/file-download';

/** A data export kept on the server for a few days. */
export interface StoredExport {
  id: number;
  fileName: string;
  sizeBytes: number;
  createdOn: string;
  expiresOn: string;
}

/** Where an account stands. The same three words for a person and for an agency. */
export type AccountState = 'active' | 'deactivated' | 'pendingDeletion';

/**
 * One reason a deletion cannot go ahead yet.
 *
 * A tenancy still in progress (code, address, and which side of it this person
 * is on), or - for a person - being the primary administrator of an agency
 * that still exists.
 */
export interface AccountBlocker {
  kind: 'tenancy' | 'primaryAdmin' | string;
  code: string | null;
  title: string;
  role: string;
}

export interface AgencyLifecycle {
  id: number;
  name: string;
  state: AccountState;
  deletionScheduledFor: string | null;
}

/** GET user-api account/status, normalised. */
export interface AccountStatus {
  state: AccountState;
  deactivatedOn: string | null;
  deletionRequestedOn: string | null;
  deletionScheduledFor: string | null;
  isAgencyMember: boolean;
  isAgencyPrimaryAdmin: boolean;
  agency: AgencyLifecycle | null;

  /** The latest paid period end that would hold a deletion back, if any. */
  paidUntil: string | null;
  deletionBlockers: AccountBlocker[];

  /** Only filled for a primary administrator. */
  agencyDeletionBlockers: AccountBlocker[];
}

/** What this tab remembers about the signed-in account between navigations. */
export interface KnownAccountState {
  state: AccountState;
  deletionScheduledFor: string | null;
}

/**
 * Deactivating, deleting and exporting an account - and the agency's own
 * equivalents for its primary administrator.
 *
 * Also the one place the website remembers whether the signed-in account is
 * held on the deactivated screen. The guard asks on every navigation, so the
 * answer is kept for the tab: from the sign-in response when it carried one,
 * otherwise from the first status call, and replaced by every call here that
 * changes it.
 */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly baseUrl = `${environment.userUrl}account/`;

  private static readonly STATE_KEY = 'accountState';
  private static readonly RETURN_URL_KEY = 'accountReturnUrl';

  /** For a browser that refuses sessionStorage: this page load still knows. */
  private memoryState: KnownAccountState | null = null;
  private memoryReturnUrl: string | null = null;

  /**
   * Until when the status endpoint is not worth asking again.
   *
   * The guard runs on every navigation. Without this a user-api that is down,
   * or one deployed without these endpoints yet, would collect one failed call
   * per page. In memory only: a reload asks again, which is the right moment.
   */
  private statusUnavailableUntil = 0;

  // ---------- reading ----------

  /**
   * Where the signed-in account stands, and what stands in the way of deleting it.
   *
   * Always marked optional-auth: it decorates the settings page and feeds the
   * guard, and a 401 on either must never cost somebody their session - the
   * interceptor would otherwise refresh, fail and sign them out of the whole
   * site. Skips the 404 redirect too, so a user-api that has not got these
   * endpoints yet leaves the page where it is.
   *
   * Emits null rather than erroring: every caller treats "could not tell" the
   * same way, which is to let the person carry on.
   */
  status(): Observable<AccountStatus | null> {
    const headers = new HttpHeaders({ 'x-optional-auth': '1', 'x-skip-404-redirect': '1' });

    return this.http.get<any>(`${this.baseUrl}status`, { headers, withCredentials: true }).pipe(
      map((response) => this.normalise(this.content(response))),
      tap((status) => {
        this.statusUnavailableUntil = 0;

        if (status) {
          this.remember(status.state, status.deletionScheduledFor);
        }
      }),
      catchError((error) => {
        // Ten minutes for a missing endpoint, which will not appear by itself
        // within a session; one minute for anything else, which might.
        this.statusUnavailableUntil = Date.now() + (error?.status === 404 ? 10 : 1) * 60_000;
        return of(null);
      })
    );
  }

  /** Whether the guard should bother asking right now. */
  canAskForStatus(): boolean {
    return Date.now() >= this.statusUnavailableUntil;
  }

  // ---------- the person's own account ----------

  deactivate(): Observable<AccountStatus | null> {
    return this.post('deactivate', {});
  }

  /** Also cancels a scheduled deletion - the same act from the person's side. */
  reactivate(): Observable<AccountStatus | null> {
    return this.post('reactivate', {});
  }

  /**
   * Schedules the deletion. The body is the typed confirmation, checked by the
   * API as well, so a stray call cannot delete an account on its own.
   */
  requestDeletion(): Observable<AccountStatus | null> {
    return this.post('delete', { confirm: 'DELETE' });
  }

  // ---------- the agency (primary administrator only) ----------

  deactivateAgency(): Observable<AccountStatus | null> {
    return this.post('agency/deactivate', {});
  }

  reactivateAgency(): Observable<AccountStatus | null> {
    return this.post('agency/reactivate', {});
  }

  requestAgencyDeletion(): Observable<AccountStatus | null> {
    return this.post('agency/delete', { confirm: 'DELETE' });
  }

  // ---------- data export ----------

  /**
   * Builds the export and keeps it for three days, so it can be downloaded
   * again - a big account, a dropped connection, a second device - without
   * building it twice. The server builds it while this waits, so for a large
   * account it takes a while; the caller shows that it is working.
   */
  prepareExport(): Observable<StoredExport> {
    return this.http
      .post<any>(`${this.baseUrl}export`, {}, { withCredentials: true })
      .pipe(map((response) => this.exportFrom(response)!));
  }

  /** The export still kept for this account, or null. Quiet: the page asks on its own. */
  latestExport(): Observable<StoredExport | null> {
    return this.http
      .get<any>(`${this.baseUrl}export/latest`, {
        withCredentials: true,
        headers: new HttpHeaders({ 'x-optional-auth': '1', 'x-skip-404-redirect': '1' })
      })
      .pipe(
        map((response) => this.exportFrom(response)),
        catchError(() => of(null))
      );
  }

  /** Saves a kept export. Emits the file name it was saved under. */
  downloadStoredExport(item: StoredExport): Observable<string> {
    return this.http
      .get(`${this.baseUrl}export/${item.id}/download`, {
        responseType: 'blob',
        observe: 'response',
        withCredentials: true,
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(map((response: HttpResponse<Blob>) => saveDownload(response, item.fileName || 'sewili-data.zip')));
  }

  /** The API's sentence from a failed export, or ''. */
  exportErrorMessage(error: unknown): Promise<string> {
    return blobErrorMessage(error);
  }

  private exportFrom(response: any): StoredExport | null {
    const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? null;

    return content?.id ? (content as StoredExport) : null;
  }

  // ---------- what this tab knows ----------

  /** The remembered state, or null when nothing has said yet. */
  known(): KnownAccountState | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    try {
      const raw = sessionStorage.getItem(AccountService.STATE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;

      return parsed && this.isState(parsed.state)
        ? { state: parsed.state, deletionScheduledFor: parsed.deletionScheduledFor ?? null }
        : null;
    } catch {
      return this.memoryState;
    }
  }

  remember(state: AccountState, deletionScheduledFor: string | null): void {
    const value: KnownAccountState = { state, deletionScheduledFor: deletionScheduledFor ?? null };
    this.memoryState = value;

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      sessionStorage.setItem(AccountService.STATE_KEY, JSON.stringify(value));
    } catch {
      // The in-memory copy covers this page load.
    }
  }

  forget(): void {
    this.memoryState = null;

    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    try {
      sessionStorage.removeItem(AccountService.STATE_KEY);
    } catch {
      // Nothing stored, then.
    }
  }

  /**
   * Takes the state from a sign-in response.
   *
   * Forgotten, not left alone, when the response does not say: whatever this
   * tab knew before belongs to whoever was signed in before, and the guard
   * asks the server instead.
   */
  rememberFromSignIn(response: any): KnownAccountState | null {
    const raw = response?.accountState ?? response?.AccountState
      ?? response?.user?.accountState ?? response?.user?.AccountState;

    const state = this.toState(raw);

    if (!state) {
      this.forget();
      return null;
    }

    const date = response?.deletionScheduledFor ?? response?.DeletionScheduledFor
      ?? response?.user?.deletionScheduledFor ?? null;

    this.remember(state, date ? String(date) : null);
    return this.known();
  }

  /** Deactivated or waiting to be deleted: either way, held on the deactivated screen. */
  isHeld(state: AccountState | null | undefined): boolean {
    return state === 'deactivated' || state === 'pendingDeletion';
  }

  /** Where the person was going when they were held, to carry on there after reactivating. */
  holdReturnUrl(url: string | null): void {
    const value = String(url ?? '').trim();

    // Never the screen itself, or reactivating would land them back on it.
    if (!value || value.startsWith('/account/')) {
      return;
    }

    this.memoryReturnUrl = value;

    try {
      sessionStorage.setItem(AccountService.RETURN_URL_KEY, value);
    } catch {
      // Memory copy only.
    }
  }

  consumeReturnUrl(): string | null {
    let value = this.memoryReturnUrl;
    this.memoryReturnUrl = null;

    try {
      value = sessionStorage.getItem(AccountService.RETURN_URL_KEY) || value;
      sessionStorage.removeItem(AccountService.RETURN_URL_KEY);
    } catch {
      // Memory copy only.
    }

    return value;
  }

  // ---------- helpers ----------

  private post(path: string, body: unknown): Observable<AccountStatus | null> {
    // A person is waiting on these, so they take the ordinary path: a 401 is
    // refreshed and retried like any other request. Only the 404 redirect is
    // skipped, so a backend without the endpoint answers with a message on the
    // page instead of throwing the person onto "page not found".
    return this.http
      .post<any>(`${this.baseUrl}${path}`, body, {
        withCredentials: true,
        headers: new HttpHeaders({ 'x-skip-404-redirect': '1' })
      })
      .pipe(
        map((response) => this.normalise(this.content(response))),
        tap((status) => {
          if (status) {
            this.remember(status.state, status.deletionScheduledFor);
          }
        })
      );
  }

  private content(response: any): any {
    return response?.responseBody?.content ?? response?.ResponseBody?.Content ?? response ?? null;
  }

  /**
   * Camel case is the contract; Pascal case is accepted as well, because a
   * .NET endpoint returning an anonymous object through the wrong serializer
   * options is a mistake made before on this platform.
   */
  private normalise(raw: any): AccountStatus | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const pick = (...keys: string[]) => {
      for (const key of keys) {
        if (raw[key] !== undefined) {
          return raw[key];
        }
      }

      return undefined;
    };

    const state = this.toState(pick('state', 'State'));

    if (!state) {
      return null;
    }

    const agencyRaw = pick('agency', 'Agency');
    const agencyState = this.toState(agencyRaw?.state ?? agencyRaw?.State);

    return {
      state,
      deactivatedOn: pick('deactivatedOn', 'DeactivatedOn') ?? null,
      deletionRequestedOn: pick('deletionRequestedOn', 'DeletionRequestedOn') ?? null,
      deletionScheduledFor: pick('deletionScheduledFor', 'DeletionScheduledFor') ?? null,
      isAgencyMember: pick('isAgencyMember', 'IsAgencyMember') === true,
      isAgencyPrimaryAdmin: pick('isAgencyPrimaryAdmin', 'IsAgencyPrimaryAdmin') === true,
      agency: agencyRaw && typeof agencyRaw === 'object'
        ? {
            id: Number(agencyRaw.id ?? agencyRaw.Id ?? 0),
            name: String(agencyRaw.name ?? agencyRaw.Name ?? ''),
            state: agencyState ?? 'active',
            deletionScheduledFor: agencyRaw.deletionScheduledFor ?? agencyRaw.DeletionScheduledFor ?? null
          }
        : null,
      paidUntil: pick('paidUntil', 'PaidUntil') ?? null,
      deletionBlockers: this.blockers(pick('deletionBlockers', 'DeletionBlockers')),
      agencyDeletionBlockers: this.blockers(pick('agencyDeletionBlockers', 'AgencyDeletionBlockers'))
    };
  }

  private blockers(value: unknown): AccountBlocker[] {
    if (!Array.isArray(value)) {
      return [];
    }

    return value.map((item: any) => ({
      kind: String(item?.kind ?? item?.Kind ?? ''),
      code: item?.code ?? item?.Code ?? null,
      title: String(item?.title ?? item?.Title ?? ''),
      role: String(item?.role ?? item?.Role ?? '')
    }));
  }

  private toState(value: unknown): AccountState | null {
    const text = String(value ?? '').trim().toLowerCase();

    switch (text) {
      case 'active': return 'active';
      case 'deactivated': return 'deactivated';
      case 'pendingdeletion': return 'pendingDeletion';
      default: return null;
    }
  }

  private isState(value: unknown): value is AccountState {
    return value === 'active' || value === 'deactivated' || value === 'pendingDeletion';
  }



}


/**
 * A date from the account endpoints, written the way the reader's language
 * writes dates - "14 October 2026", not an ISO string.
 *
 * Empty for a missing or unreadable value, so a template can test it.
 */
export function formatAccountDate(value: string | null | undefined, language: string): string {
  const date = new Date(String(value ?? '').trim());

  if (!value || Number.isNaN(date.getTime())) {
    return '';
  }

  // Sinhala and Tamil are asked for as spoken in Sri Lanka, which is who reads
  // them here; the browser falls back on its own if it lacks the locale.
  const locale = language === 'si' ? 'si-LK' : language === 'ta' ? 'ta-LK' : language || 'en';

  try {
    return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }
}
