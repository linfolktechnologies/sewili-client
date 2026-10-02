import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, of, shareReplay, timeout } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { EncryptionService } from '../../shared/common/encryption.service';

/**
 * Keeps the signed in session alive without the person noticing.
 *
 * The access token is short lived and the Keycloak refresh token is not; the
 * whole job is to spend the second on a new first before anything the user is
 * looking at can fail. Three things trigger it, and they exist because a
 * session can go stale in three different ways:
 *
 *   - coming back to the site, where the token expired while the tab was shut;
 *   - sitting on the site, where it expires under them mid-session;
 *   - a request being refused anyway, because a clock was out or the token was
 *     revoked early.
 *
 * The first two are the ones that matter. Refreshing only on the third means
 * every return to the site costs at least one failed request, and the screen
 * has already painted as signed in by the time it is answered.
 */
@Injectable({ providedIn: 'root' })
export class SessionRefreshService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly encryption = inject(EncryptionService);

  /**
   * Raw client, on the backend rather than HttpClient's interceptor chain.
   *
   * Refreshing through the normal chain would put a 401 from the refresh call
   * into the interceptor that triggers refreshes.
   */
  private readonly http = new HttpClient(inject(HttpBackend));

  private readonly refreshUrl = environment.authUrl + 'auth/refresh';

  /**
   * The one refresh in flight, shared by everybody who asks while it runs.
   *
   * This is the load bearing part. A page opens with a handful of requests
   * behind it; when the token has expired they all come back 401 at once, and
   * without this each one started its own refresh. Keycloak hands out a new
   * refresh token on every exchange and the API stores it over the old one, so
   * the first call to land invalidates the token the others are still holding:
   * one refresh succeeded, the rest were refused, and being refused after a
   * refresh is what the interceptor reads as a dead session. The result was a
   * user bounced to the sign in page precisely because their session had just
   * been renewed.
   */
  private inFlight: Observable<boolean> | null = null;

  /** Fires shortly before the current token expires. */
  private timer: any = null;

  private listenersBound = false;

  /**
   * Whether the last failed exchange was the server refusing the refresh token,
   * as opposed to the network being unreachable.
   *
   * The difference decides whether somebody is signed out. A refused token
   * means the session really is over; a failed connection means we do not know,
   * and signing them out for a dropped wifi packet is how a working session is
   * thrown away.
   */
  private lastFailureWasRejection = false;

  /** Refresh this long before expiry, so a request never races the clock. */
  private readonly earlySeconds = 90;

  /**
   * Treat a token with less than this left as already gone.
   *
   * Covers a slow network and a client clock that is a little fast, both of
   * which otherwise produce a token that passed the check here and is expired
   * by the time the server reads it.
   */
  private readonly skewSeconds = 30;

  /**
   * The longest the first screen waits for a session refresh.
   *
   * The whole app waits for ensureFreshSession before drawing anything, and the
   * request had no limit at all, so a slow or hung auth-api kept a signed-in
   * visitor on a blank page for as long as the browser let the request run.
   * Past this the app starts anyway; the exchange carries on in the background
   * and the interceptor refreshes again on the first refusal.
   */
  private static readonly STARTUP_REFRESH_TIMEOUT_MS = 4000;

  /** Where the API's own encrypted role blob is kept, to be sent back as a header. */
  static readonly ROLES_HEADER_KEY = 'userRolesEnc';

  /**
   * Called once at startup, before the first screen is drawn.
   *
   * Resolves either way and never redirects: at this point nothing has rendered
   * and nothing has been asked for, so a failure here means "start as a signed
   * out visitor", not "throw the person at an error page".
   */
  ensureFreshSession(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return Promise.resolve();
    }

    this.bindListeners();

    // Nothing to keep alive for somebody who was never signed in. Asking anyway
    // would mean a pointless 401 on every anonymous page load.
    if (!this.looksSignedIn()) {
      return Promise.resolve();
    }

    if (!this.needsRefresh()) {
      this.scheduleNext();
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.refresh().pipe(
        // A timeout is not a rejection: the session is left alone rather than
        // cleared, because a slow server says nothing about whether it is valid.
        timeout({ first: SessionRefreshService.STARTUP_REFRESH_TIMEOUT_MS, with: () => of(false) })
      ).subscribe({
        next: (renewed) => {
          // The session is genuinely over, and we know it before anything has
          // rendered. Clearing here is what stops the app painting as signed
          // in, firing its opening requests, collecting a 401 on each and only
          // then bouncing the person to an error page. No redirect: they are
          // simply a visitor now, and whatever page they asked for can decide
          // for itself whether that is allowed.
          //
          // Only on an outright rejection. A refresh that failed because the
          // network was down leaves the session alone, to be retried on the
          // next request or when the tab is next looked at.
          if (!renewed && this.lastFailureWasRejection) {
            this.clearSession();
          }

          resolve();
        },
        error: () => resolve()
      });
    });
  }

  /**
   * Drops this browser's copy of the session.
   *
   * Deliberately narrow: the auth keys and nothing else. A returning visitor
   * whose token has simply expired should not also lose their language, their
   * cart or the draft they were half way through.
   */
  private clearSession(): void {
    const keys = ['isLoggedIn', 'token', 'Availability', SessionRefreshService.ROLES_HEADER_KEY, 'authUser'];

    for (const key of keys) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }

    localStorage.setItem('isLoggedIn', 'false');
    sessionStorage.setItem('isLoggedIn', 'false');
  }

  /**
   * Exchanges the refresh cookie for a new token pair.
   *
   * Everyone who calls this while one is running gets that one, not a second.
   * Emits true when the session was renewed.
   */
  refresh(): Observable<boolean> {
    if (!isPlatformBrowser(this.platformId)) {
      return of(false);
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = this.http
      .post<any>(this.refreshUrl, {}, { withCredentials: true })
      .pipe(
        map((response) => {
          const token = String(response?.accessToken || '').trim();

          if (!token) {
            return false;
          }

          // The refresh cookie belongs to the browser, not to this tab: the
          // admin console signs in through the same API, and so did whoever
          // used this browser last. A renewal that comes back as somebody
          // other than the person on screen is not this session renewed - it
          // is somebody else's, and adopting it is how a page signed in as one
          // account came to read and write another's trades profile.
          if (!this.belongsToSignedInUser(token)) {
            this.lastFailureWasRejection = true;
            this.endMismatchedSession();
            return false;
          }

          this.lastFailureWasRejection = false;
          this.applySession(token, String(response?.encryptedRoles || '').trim());
          this.scheduleNext();
          return true;
        }),
        catchError((error) => {
          // 401 is the API saying the refresh cookie is missing or spent.
          // Anything else - a timeout, a 502, status 0 - says nothing about
          // the session, only about the connection.
          this.lastFailureWasRejection = error?.status === 401;
          return of(false);
        }),

        // shareReplay so late subscribers get the same answer rather than
        // firing the request again, and refCount:false so the result survives
        // the first subscriber unsubscribing.
        shareReplay({ bufferSize: 1, refCount: false })
      );

    // Cleared once settled, so the next expiry starts a fresh exchange.
    this.inFlight.subscribe({
      next: () => { this.inFlight = null; },
      error: () => { this.inFlight = null; }
    });

    return this.inFlight;
  }

  /**
   * Takes the session a sign-in just issued, in place of whatever was here.
   *
   * Everything from the previous session goes first, whether or not the
   * response carried a replacement. A sign-in on a browser where somebody was
   * still signed in used to leave their token behind, and it went on being
   * sent as the bearer header under the new person's name.
   */
  adoptSignIn(accessToken: string, encryptedRoles: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    for (const key of ['token', SessionRefreshService.ROLES_HEADER_KEY]) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }

    this.checkedToken = '';

    const token = String(accessToken || '').replace(/^Bearer\s+/i, '').trim();

    if (token) {
      this.applySession(token, String(encryptedRoles || '').trim());
      this.scheduleNext();
    } else if (encryptedRoles) {
      localStorage.setItem(SessionRefreshService.ROLES_HEADER_KEY, encryptedRoles);
      sessionStorage.setItem(SessionRefreshService.ROLES_HEADER_KEY, encryptedRoles);
    }
  }

  /** True when there is no usable access token left. */
  needsRefresh(): boolean {
    const expiry = this.expiryOf(this.readToken());

    // No token, or one we cannot read. Something is there claiming to be a
    // session, so it is worth one exchange rather than an assumption.
    if (expiry === null) {
      return true;
    }

    return expiry - Date.now() <= this.skewSeconds * 1000;
  }

  /** Whether this browser believes it is holding a session. */
  looksSignedIn(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    return localStorage.getItem('isLoggedIn') === 'true'
      || sessionStorage.getItem('isLoggedIn') === 'true'
      || !!this.readToken();
  }

  /** The access token as it stands, for a request being retried after a refresh. */
  currentToken(): string {
    return this.readToken();
  }

  /** The API's encrypted role blob, for the X-User-Roles header. */
  storedEncryptedRoles(): string {
    if (!isPlatformBrowser(this.platformId)) {
      return '';
    }

    return localStorage.getItem(SessionRefreshService.ROLES_HEADER_KEY)
      || sessionStorage.getItem(SessionRefreshService.ROLES_HEADER_KEY)
      || '';
  }

  /**
   * Writes the renewed session down.
   *
   * Roles are stored twice, deliberately, because two different readers need
   * them in two different forms. The API's blob goes back verbatim as a header,
   * which is what the services decrypt. The roles inside the new token are also
   * decoded and written to this app's own store, so a role granted or taken
   * away since sign in is reflected on screen rather than staying whatever it
   * was when the person last typed their password.
   */
  private applySession(accessToken: string, encryptedRoles: string): void {
    localStorage.setItem('token', accessToken);
    sessionStorage.setItem('token', accessToken);

    // Still signed in - a refresh that lands is proof of it, and a stale
    // 'false' here would keep the rest of the app treating them as a visitor.
    localStorage.setItem('isLoggedIn', 'true');
    sessionStorage.setItem('isLoggedIn', 'true');

    if (encryptedRoles) {
      localStorage.setItem(SessionRefreshService.ROLES_HEADER_KEY, encryptedRoles);
      sessionStorage.setItem(SessionRefreshService.ROLES_HEADER_KEY, encryptedRoles);
    }

    const roles = this.rolesFrom(accessToken);

    if (roles.length > 0) {
      // Same shape and same encryption AuthService.setRoles writes, so
      // getRoles() reads this without knowing where it came from.
      const encrypted = this.encryption.encrypt(JSON.stringify(roles));
      localStorage.setItem('Availability', encrypted);
      sessionStorage.setItem('Availability', encrypted);
    }
  }

  /** Refreshes a little before expiry, so no request ever meets a dead token. */
  private scheduleNext(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    const expiry = this.expiryOf(this.readToken());

    if (expiry === null) {
      return;
    }

    const dueIn = expiry - Date.now() - this.earlySeconds * 1000;

    // setTimeout takes a 32 bit delay; anything longer wraps round and fires
    // immediately. Long sessions are picked up by the visibility check instead.
    const maxDelay = 2_147_483_000;

    if (dueIn <= 0 || dueIn > maxDelay) {
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = null;

      if (this.looksSignedIn()) {
        this.refresh().subscribe({ error: () => { } });
      }
    }, dueIn);
  }

  /**
   * A tab left open for a day is a token that expired hours ago, and its timer
   * may never have fired - browsers throttle timers in background tabs. Coming
   * back to the tab is the moment to check.
   */
  private bindListeners(): void {
    if (this.listenersBound || typeof document === 'undefined') {
      return;
    }

    this.listenersBound = true;

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') {
        return;
      }

      if (this.looksSignedIn() && this.needsRefresh()) {
        this.refresh().subscribe({ error: () => { } });
      }
    });
  }

  private readToken(): string {
    if (!isPlatformBrowser(this.platformId)) {
      return '';
    }

    const raw = localStorage.getItem('token') || sessionStorage.getItem('token') || '';
    const token = raw.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
      return '';
    }

    // Asked on every request, so the answer is kept for the token it was
    // worked out for; it only changes when the token or the person does.
    const person = this.storedPersonRaw();
    if (token === this.checkedToken && person === this.checkedPerson) {
      return this.checkedResult ? token : '';
    }

    const belongs = this.belongsToSignedInUser(token);
    this.checkedToken = token;
    this.checkedPerson = person;
    this.checkedResult = belongs;

    if (!belongs) {
      // Somebody else's, left from before the current sign-in. Never sent:
      // the APIs take a tab's own token over the shared cookie, so sending
      // it would make this page act as them.
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
      return '';
    }

    return token;
  }

  private checkedToken = '';
  private checkedPerson: string | null = null;
  private checkedResult = true;

  private storedPersonRaw(): string | null {
    return localStorage.getItem('authUser') ?? sessionStorage.getItem('authUser');
  }

  /**
   * Whether a token is the person this browser shows as signed in.
   *
   * By Keycloak id first and email second; either matching is enough, so a
   * stored profile missing one of them is not mistaken for somebody else. When
   * nothing can be compared - no profile yet, mid sign-up - the answer is yes:
   * this guards against a known person being swapped, not against an unknown.
   */
  private belongsToSignedInUser(token: string): boolean {
    const payload = this.payloadOf(token);

    if (!payload) {
      return true;
    }

    let person: Record<string, any> | null = null;
    try {
      person = JSON.parse(this.storedPersonRaw() || 'null');
    } catch {
      person = null;
    }

    if (!person || typeof person !== 'object') {
      return true;
    }

    const norm = (value: unknown) => String(value ?? '').trim().toLowerCase();

    const personId = norm(person['keycloakUserId'] ?? person['KeycloakUserId'] ?? person['keyCloakUserId']);
    const personEmail = norm(person['email'] ?? person['Email'] ?? person['emailAddress']);
    const tokenId = norm(payload['sub']);
    const tokenEmail = norm(payload['email']);

    const idComparable = !!personId && !!tokenId;
    const emailComparable = !!personEmail && !!tokenEmail;

    if (!idComparable && !emailComparable) {
      return true;
    }

    return (idComparable && personId === tokenId) || (emailComparable && personEmail === tokenEmail);
  }

  /**
   * This browser is now holding somebody else's session. The page is signed
   * out and reloaded onto the sign-in screen, so nothing keeps showing one
   * account while the server answers as another.
   *
   * Wider than clearSession: the profile keys go too, or the navbar would go
   * on showing the previous name. And the sign-out is marked as forced, which
   * is what stops it being undone - the server's "is anyone signed in?" is
   * truthfully yes, as the other person, and without the mark that answer put
   * this page straight back into a session with nobody to compare it to.
   */
  private endMismatchedSession(): void {
    for (const key of SessionRefreshService.PERSON_KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }

    for (const store of [localStorage, sessionStorage]) {
      store.setItem('isLoggedIn', 'false');
      store.setItem(SessionRefreshService.FORCED_SIGN_OUT_KEY, 'true');
    }

    this.checkedToken = '';

    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth/')) {
      window.location.assign('/auth/login');
    }
  }

  /** Everything stored about the signed-in person, as opposed to the visitor. */
  private static readonly PERSON_KEYS = [
    'isLoggedIn', 'token', 'Availability', SessionRefreshService.ROLES_HEADER_KEY, 'authUser',
    'userName', 'userCode', 'documentId', 'userImage', 'firstName', 'lastName', 'fullName',
    'email', 'phone', 'rentalApplications', 'isFirstTimeLogin', 'emailVerified', 'mfaComplete'
  ];

  /** AuthLoginService's flag for "signed out here; do not ask the server". Cleared by a sign-in. */
  private static readonly FORCED_SIGN_OUT_KEY = 'auth_forced_logged_out';

  /** Expiry in epoch milliseconds, or null when the token cannot be read. */
  private expiryOf(token: string): number | null {
    const payload = this.payloadOf(token);
    const exp = Number(payload?.['exp']);

    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  }

  /**
   * The application roles the token was signed with.
   *
   * Keycloak's own housekeeping roles are dropped, matching what the APIs do
   * with the same claim. Without that, "offline_access" turns up in the role
   * list the UI reasons about.
   */
  private rolesFrom(token: string): string[] {
    const payload = this.payloadOf(token);

    if (!payload) {
      return [];
    }

    const system = new Set([
      'offline_access',
      'uma_authorization',
      'default-roles-sewili',
      'default-roles',
      'create-realm',
      'admin',
      'manage-account',
      'manage-account-links',
      'view-profile'
    ]);

    const collected: string[] = [];

    const realm = payload['realm_access']?.['roles'];
    if (Array.isArray(realm)) {
      collected.push(...realm);
    }

    const resource = payload['resource_access'];
    if (resource && typeof resource === 'object') {
      for (const client of Object.values<any>(resource)) {
        if (Array.isArray(client?.roles)) {
          collected.push(...client.roles);
        }
      }
    }

    return [...new Set(
      collected
        .map((role) => String(role ?? '').trim())
        .filter((role) => role.length > 0 && !system.has(role.toLowerCase()))
    )];
  }

  /** The JWT's middle segment, or null if it is not a readable JWT. */
  private payloadOf(token: string): Record<string, any> | null {
    if (!token) {
      return null;
    }

    const segments = token.split('.');

    if (segments.length < 2) {
      return null;
    }

    try {
      // base64url, and atob wants plain base64 with its padding.
      const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);

      // decodeURIComponent(escape(...)) so a name outside ASCII survives.
      const json = decodeURIComponent(
        atob(padded)
          .split('')
          .map((char) => '%' + ('00' + char.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );

      return JSON.parse(json);
    } catch {
      return null;
    }
  }
}

/**
 * Bridges the service into an APP_INITIALIZER factory.
 *
 * Returned as a promise the bootstrap waits on, so the very first render
 * already has a live token behind it. That is the difference between a return
 * visit that just works and one that paints, fails a request and recovers.
 */
export function refreshSessionOnStartup(session: SessionRefreshService) {
  return () => session.ensureFreshSession();
}
