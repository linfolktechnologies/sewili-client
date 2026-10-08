import { Injectable, inject, Injector } from '@angular/core';
import { environment } from '../../../environments/environment';
import { DeviceInfo, SocialLoginModel } from '../../shared/models/login.model';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { CommonService } from '../../shared/common/common.service';
import { EncryptionService } from '../../shared/common/encryption.service';
import { UserService } from '../user-profile/user.service';
import { GlobalService } from '../../shared/common/global.service';
import { map, Observable } from 'rxjs';
import { ResponseModel } from '../../shared/models/response.mode';
import { isPlatformBrowser } from '@angular/common';
import { Inject, PLATFORM_ID } from '@angular/core';
import { Router } from '@angular/router';
import { IpServiceService } from '../../shared/common/ip-service';
import { UserPreferenceService } from '../../shared/i18n/user-preference.service';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';
import { AccountService } from '../account/account.service';

export interface SocialLoginRequest {
  idToken: string;
  provider: 'Google' | 'Facebook';
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  image?: string;
}

interface SocialLoginApiRequestDto {
  IdToken: string;
  Provider: string;
  Email: string;
  FirstName?: string;
  LastName?: string;
  Name?: string;
  Image?: string;
  ProfileImage?: string;
}

export interface SocialLoginResponse {
  isNewUser?: boolean | string;
  setPasswordToken?: string;
  isLoggedIn?: boolean;
  [key: string]: any;
}

export interface PendingSocialUserProfile {
  userCode?: string;
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  provider?: 'Google' | 'Facebook';
}

export interface AddAgentToUserRequest {
  userCode: string;
  isStandalone: boolean;
  tenantId?: string | null;
  agent?: {
    title?: string;
    name?: string;
    domainName?: string;
    domainVerified?: boolean;
    description?: string;
  } | null;
}

@Injectable({
  providedIn: 'root',
})
export class AuthLoginService {
  baseUrl = environment.authUrl + 'auth/';
  public decodedToken: any;
  socialModel!: SocialLoginModel;
  private readonly rawHttp: HttpClient;
  private serverLoggedInRequest: Promise<boolean> | null = null;
  private readonly authStateChangeStorageKey = 'auth_state_changed_at';
  private readonly forceLoggedOutStorageKey = 'auth_forced_logged_out';
  private readonly postLoginRedirectStorageKey = 'post_login_redirect_url';
  private readonly rentalApplicationsStorageKey = 'rentalApplications';
  private readonly pendingSocialUserProfileStorageKey = 'pending_social_user_profile';
  private readonly forceAgentOnboardingStorageKey = 'force_agent_onboarding';
  private readonly socialOnboardingRequiredStorageKey = 'social_onboarding_required';
  private readonly emptyTenantId = '00000000-0000-0000-0000-000000000000';
  /**
   * Resolved when it is needed rather than injected in the constructor. This
   * service is constructed very early in the login path, and pulling in a
   * dependency that itself depends on HttpClient's interceptor chain from the
   * constructor risks a circular resolution; asking for it at call time does
   * not.
   */
  private readonly injector = inject(Injector);

  constructor(
    private http: HttpClient,
    private httpBackend: HttpBackend,
    private ipService: IpServiceService,
    private router: Router,
    //private jwtHelperService: JwtHelperService, // Inject instead of creating manually
    private commonService: CommonService,
    private userService: UserService,
    private globalService: GlobalService,
    private encryptionService: EncryptionService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {
    this.rawHttp = new HttpClient(this.httpBackend);
  }

  login(model: any) {
    let deviceInfo = {} as DeviceInfo;
    //deviceInfo.iPAddress = this.ipService.getIPAddress();
    model.device = deviceInfo;
    return this.http
      .post(this.baseUrl + 'loginKC', model, { withCredentials: true })
      .pipe(
        map((response: any) => {
          this.handleLoginResponse(response, model);
          return response;
        })
      );
  }

  /**
   * Replaces the stored token with the one this sign-in issued.
   *
   * Every successful sign-in goes through here, including a social sign-up
   * that has not finished onboarding: the server has already given that browser
   * the new person's cookies, and a token from whoever was signed in before
   * would otherwise outrank them.
   */
  private adoptSessionFrom(response: any): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const accessToken = String(
      response?.accessToken ?? response?.token ?? response?.id_token ?? ''
    ).trim();

    this.injector.get(SessionRefreshService).adoptSignIn(
      accessToken,
      String(response?.encryptedRoles ?? '').trim()
    );
  }

  socialLogin(model: SocialLoginRequest): Observable<SocialLoginResponse> {
    const payload: SocialLoginApiRequestDto = {
      IdToken: String(model.idToken || '').trim(),
      Provider: String(model.provider || '').trim(),
      Email: String(model.email || '').trim(),
      FirstName: String(model.firstName || '').trim() || undefined,
      LastName: String(model.lastName || '').trim() || undefined,
      Name: String(model.name || '').trim() || undefined,
      Image: String(model.image || '').trim() || undefined,
      ProfileImage: String(model.image || '').trim() || undefined,
    };

    return this.http
      .post<SocialLoginResponse>(this.baseUrl + 'SocialLogin', payload, { withCredentials: true })
      .pipe(
        map((response: SocialLoginResponse) => {
          const normalizedIsNewUser = this.normalizeBooleanLike(response?.isNewUser);
          const normalizedResponse: SocialLoginResponse = {
            ...(response || {}),
            isNewUser: normalizedIsNewUser,
          };

          if (normalizedIsNewUser === false) {
            this.handleLoginResponse(normalizedResponse, null);
          } else if (isPlatformBrowser(this.platformId) && (normalizedResponse as any)?.isLoggedIn === true) {
            // A new account mid sign-up is not handled as a sign-in yet, but
            // its session is real - and the profile and token of whoever used
            // this browser before are not theirs.
            localStorage.removeItem('authUser');
            sessionStorage.removeItem('authUser');
            this.adoptSessionFrom(normalizedResponse);
          }

          return normalizedResponse;
        })
      );
  }

  setPassword(model: {
    setPasswordToken: string;
    newPassword: string;
    username?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    name?: string;
    provider?: 'Google' | 'Facebook';
  }): Observable<any> {
    return this.rawHttp.post(this.baseUrl + 'setPassword', model);
  }

  setPendingSocialUserProfile(profile: PendingSocialUserProfile | null | undefined): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    if (!profile) {
      sessionStorage.removeItem(this.pendingSocialUserProfileStorageKey);
      return;
    }

    sessionStorage.setItem(this.pendingSocialUserProfileStorageKey, JSON.stringify(profile));
  }

  getPendingSocialUserProfile(): PendingSocialUserProfile | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    const raw = sessionStorage.getItem(this.pendingSocialUserProfileStorageKey);
    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  clearPendingSocialUserProfile(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.removeItem(this.pendingSocialUserProfileStorageKey);
  }

  setForceAgentOnboarding(isRequired: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const value = isRequired ? 'true' : 'false';
    sessionStorage.setItem(this.forceAgentOnboardingStorageKey, value);
  }

  isForceAgentOnboarding(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    return sessionStorage.getItem(this.forceAgentOnboardingStorageKey) === 'true';
  }

  clearForceAgentOnboarding(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.removeItem(this.forceAgentOnboardingStorageKey);
  }

  setSocialOnboardingRequired(isRequired: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.setItem(this.socialOnboardingRequiredStorageKey, isRequired ? 'true' : 'false');
  }

  isSocialOnboardingRequired(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    return sessionStorage.getItem(this.socialOnboardingRequiredStorageKey) === 'true';
  }

  finalizeAgentOnboardingSession(response?: unknown, fallbackTenantId?: string | null): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const storedUser = this.getStoredAuthUser() || {};
    const tenantId = this.resolveTenantIdFromOnboardingResponse(response, fallbackTenantId);
    const updatedUser: Record<string, unknown> = { ...storedUser };

    if (tenantId && !this.isEmptyTenantId(tenantId)) {
      updatedUser['tenantId'] = tenantId;
      updatedUser['TenantId'] = tenantId;
      updatedUser['tenantID'] = tenantId;
      updatedUser['TenantID'] = tenantId;
    }

    localStorage.setItem('authUser', JSON.stringify(updatedUser));
    sessionStorage.setItem('authUser', JSON.stringify(updatedUser));
    localStorage.setItem('isLoggedIn', 'true');
    sessionStorage.setItem('isLoggedIn', 'true');
    this.markForcedLoggedOut(false);
    this.clearForceAgentOnboarding();
    this.setSocialOnboardingRequired(false);
    this.emitAuthStateChanged(true);
  }

  requiresForcedAgentOnboarding(user?: unknown): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    const resolvedUser = user && typeof user === 'object'
      ? user
      : this.getStoredAuthUser();
    const tenantId = this.extractTenantId(resolvedUser);

    if (tenantId && !this.isEmptyTenantId(tenantId)) {
      // Self-heal stale onboarding flags once tenant is valid.
      this.clearForceAgentOnboarding();
      this.setSocialOnboardingRequired(false);
      return false;
    }

    if (this.isEmptyTenantId(tenantId)) {
      return true;
    }

    if (!this.isSocialOnboardingRequired()) {
      return false;
    }

    if (this.isForceAgentOnboarding()) {
      return true;
    }

    return false;
  }

  redirectToForcedAgentOnboarding(user?: unknown, returnUrl?: string | null): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) {
      return Promise.resolve(false);
    }

    const userCode = this.extractUserCode(
      user,
      this.getStoredAuthUser(),
      this.getPendingSocialUserProfile()
    );
    const queryParams: Record<string, string> = {
      forceAgentOnboarding: 'true',
    };

    if (userCode) {
      queryParams['userCode'] = userCode;
    }

    const normalizedReturnUrl = String(returnUrl || '').trim();
    if (normalizedReturnUrl) {
      queryParams['returnUrl'] = normalizedReturnUrl;
    }

    this.setSocialOnboardingRequired(true);
    this.setForceAgentOnboarding(true);
    return this.router.navigate(['/auth-signup'], { queryParams });
  }

  redirectLoggedInUser(returnUrl?: string | null): Promise<boolean> {
    if (this.requiresForcedAgentOnboarding()) {
      return this.redirectToForcedAgentOnboarding(undefined, returnUrl || null);
    }

    const normalizedReturnUrl = String(returnUrl || '').trim();
    return this.router.navigateByUrl(normalizedReturnUrl || '/home');
  }

  private handleLoginResponse(response: any, model: any): void {
    if (!response) {
      return;
    }

    // Authenticated, but the session was withheld pending a code. Nothing is
    // stored and no redirect happens - the person is not signed in yet, and
    // recording that they are would be the one lie the whole arrangement
    // exists to avoid.
    if (response.mfaRequired === true) {
      this.router.navigate(['/auth/mfa-challenge']);
      return;
    }

    const user = response.user;
    if (response.isLoggedIn == true) {
      if (isPlatformBrowser(this.platformId)) {
        // The person first, then their token: the token is only ever used if
        // it matches the stored profile, so writing it against the previous
        // person's profile would throw it away.
        if (user) {
          localStorage.setItem('authUser', JSON.stringify(user));
          sessionStorage.setItem('authUser', JSON.stringify(user));
        }

        localStorage.setItem('isLoggedIn', 'true');
        sessionStorage.setItem('isLoggedIn', 'true');
        this.markForcedLoggedOut(false);

        this.adoptSessionFrom(response);
      }

      const loginRoles = this.extractRolesFromLoginResponse(response);
      this.setRoles(loginRoles);

      if (user && isPlatformBrowser(this.platformId)) {
        const firstName = String(user.firstName ?? user.given_name ?? '').trim();
        const lastName = String(user.lastName ?? user.family_name ?? '').trim();
        const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
        const userName = String(user.userName ?? user.username ?? '').trim();
        const email = String(user.email ?? user.emailAddress ?? '').trim();
        const phone = String(user.phoneNumber ?? user.phone ?? '').trim();
        const avatar = String(user.profileImage ?? user.image ?? user.picture ?? '').trim();

        localStorage.setItem('documentId', String(user.documentId ?? ''));
        localStorage.setItem('userName', userName);
        localStorage.setItem('userImage', avatar);
        localStorage.setItem('firstName', firstName);
        localStorage.setItem('lastName', lastName);
        localStorage.setItem('fullName', fullName || firstName || userName);
        localStorage.setItem('email', email);
        localStorage.setItem('phone', phone);
        localStorage.setItem('authUser', JSON.stringify(user));

        const rentalApplications = response.rentalApplications ?? user.rentalApplications ?? [];
        localStorage.setItem(this.rentalApplicationsStorageKey, JSON.stringify(rentalApplications));
        sessionStorage.setItem(this.rentalApplicationsStorageKey, JSON.stringify(rentalApplications));
        localStorage.setItem('isFirstTimeLogin', String(user.isFirstTimeLogin ?? false));

        // The account's language now outranks whatever this browser guessed.
        // Read from the API rather than the login payload so it stays correct
        // even for a login response that does not carry preferences.
        this.injector.get(UserPreferenceService).loadAndApply().subscribe();
      }

      const loggedInTenantId = this.extractTenantId(user, response);
      const isSocialLoginFlow = this.isSocialLoginModel(model);
      const requiresSocialOnboarding = isSocialLoginFlow && this.isEmptyTenantId(loggedInTenantId);
      this.setSocialOnboardingRequired(requiresSocialOnboarding);

      const postLoginRedirectUrl = this.consumePostLoginRedirectUrl();

      // A deactivated account, or one waiting to be deleted, signs in like any
      // other - that is how it gets back - but lands on the screen that says
      // so, ahead of onboarding or wherever it was headed. Where it was headed
      // is kept, so reactivating carries on there. Remembered for the tab
      // either way, which is what lets the guard answer without asking.
      const account = this.injector.get(AccountService);
      const accountState = account.rememberFromSignIn(response);

      if (account.isHeld(accountState?.state)) {
        account.holdReturnUrl(postLoginRedirectUrl);
        this.emitAuthStateChanged(true);
        this.router.navigateByUrl('/account/deactivated');
        return;
      }

      if (requiresSocialOnboarding || this.requiresForcedAgentOnboarding(user)) {
        this.emitAuthStateChanged(true);
        this.redirectToForcedAgentOnboarding(user, postLoginRedirectUrl);
        return;
      }

      this.clearForceAgentOnboarding();
      this.setSocialOnboardingRequired(false);
      this.emitAuthStateChanged(true);
      this.router.navigateByUrl(postLoginRedirectUrl || '/home');
      return;
    }

    if (model?.token != null) {
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('RegisterInfo', JSON.stringify(model));
      }
      (<any>this.router).navigate(['/userinfo']);
    }
  }


  /**
   * Describes an agency invitation before there is an account to authenticate.
   * Anonymous by necessity: the recipient does not exist yet.
   */
  previewInvitation(token: string): Observable<any> {
    return this.rawHttp
      .get<any>(`${environment.authUrl}invitations/${encodeURIComponent(token)}`)
      .pipe(map((response: any) => response?.responseBody?.content ?? null));
  }

  /**
   * Joins an account that already exists to the agency that invited it.
   *
   * Anonymous, like the preview: the token was emailed to the address on the
   * account, so holding it is the proof - the same standard a password reset
   * relies on.
   */
  acceptInvitation(token: string): Observable<any> {
    return this.rawHttp
      .post<any>(`${environment.authUrl}invitations/${encodeURIComponent(token)}/accept`, {})
      .pipe(map((response: any) => response?.responseBody?.content ?? null));
  }

  /**
   * Creates the agency somebody has already paid for.
   *
   * The API refuses without an active, unspent plan - that check is the
   * paywall, not the pricing page, which anybody can skip.
   */
  createAgency(model: { Name: string; Title?: string; DomainName?: string; Description?: string }): Observable<any> {
    return this.http.post<any>(this.baseUrl + 'createAgency', model);
  }

  register(model: any) {
    return this.http.post(this.baseUrl + 'registerKC', model);
  }

  // ---------- email verification ----------

  /**
   * Confirms the address someone signed up with.
   *
   * rawHttp rather than http: the account exists but is allowed to do nothing
   * until this succeeds, and an interceptor that reacts to auth failures must
   * not bounce the one request that ends that state.
   */
  verifyEmail(email: string, code: string) {
    return this.rawHttp.post<any>(this.baseUrl + 'verifyEmail', { email, code });
  }

  /** Sends another code. Answers the same way whether or not the address exists. */
  resendVerificationCode(email: string) {
    return this.rawHttp.post<any>(this.baseUrl + 'resendVerificationCode', { email });
  }

  /**
   * Whether the signed-in account has confirmed its address, and which one.
   *
   * The address comes from the server rather than from storage, because the
   * flow has to survive closing the tab and logging in again - at which point
   * the browser remembers nothing.
   */
  emailVerificationStatus() {
    return this.rawHttp.get<any>(this.baseUrl + 'emailVerificationStatus', { withCredentials: true });
  }

  // ---------- authenticator app ----------

  /**
   * Whether this account has an authenticator set up.
   *
   * Marked optional-auth so a signed-out visitor does not have their session
   * torn down by the interceptor: the reminder asks on every page, including
   * public ones, and a 401 there is the ordinary case rather than a fault.
   */
  mfaStatus() {
    return this.rawHttp.get<any>(this.baseUrl + 'mfaStatus', {
      withCredentials: true,
      headers: { 'x-optional-auth': '1' }
    });
  }

  /** Starts enrolment and returns the QR, the URL behind it, and the typed key. */
  startMfaSetup() {
    return this.rawHttp.post<any>(this.baseUrl + 'mfaSetup', {}, { withCredentials: true });
  }

  /** Proves a code from the app, which is what completes setup. */
  verifyMfaCode(code: string) {
    return this.rawHttp.post<any>(this.baseUrl + 'mfaVerify', { code }, { withCredentials: true });
  }

  /**
   * Answers the challenge that sign-in raised, and collects the session it
   * withheld.
   *
   * A separate call from verifyMfaCode on purpose: that one adds a factor to
   * an account already signed in, this one is how a sign-in completes. They
   * look alike and are opposite - one requires a session, the other exists
   * because there is not one yet.
   */
  mfaChallenge(code: string) {
    return this.rawHttp
      .post<any>(this.baseUrl + 'mfaChallenge', { code }, { withCredentials: true })
      .pipe(map((response: any) => {
        this.handleLoginResponse(response, null);
        return response;
      }));
  }

  /**
   * Remembered answer to "has this account set up an authenticator".
   *
   * Only a yes is cached, and only for the tab. Setup is one-way, so a true
   * answer cannot go stale - but a false one must not stick, or somebody who
   * has just finished would keep being reminded until they reloaded.
   */
  private mfaComplete: boolean | null = null;

  markMfaComplete(complete: boolean): void {
    this.mfaComplete = complete ? true : null;

    try {
      if (complete) {
        sessionStorage.setItem('mfaComplete', 'true');
      } else {
        sessionStorage.removeItem('mfaComplete');
      }
    } catch {
      // Private windows and blocked storage. The in-memory copy still holds
      // for this page load, which is the case that matters.
    }
  }

  isMfaComplete(): boolean {
    if (this.mfaComplete === true) {
      return true;
    }

    try {
      return sessionStorage.getItem('mfaComplete') === 'true';
    } catch {
      return false;
    }
  }

  /**
   * Remembered answer to "has this account confirmed its address".
   *
   * Only ever cached when true. Verification is one way - an account is never
   * un-verified - so a remembered yes cannot go stale, while a remembered no
   * would keep somebody locked on the verification page after they had passed
   * it, which is the failure that matters.
   */
  private emailVerified: boolean | null = null;

  markEmailVerified(verified: boolean): void {
    this.emailVerified = verified ? true : null;

    try {
      if (verified) {
        sessionStorage.setItem('emailVerified', 'true');
      } else {
        // Cleared, not merely left alone.
        //
        // This only ever wrote the yes. A stored "true" therefore outlived the
        // server saying otherwise: the in-memory flag went back to null, the
        // stored one stayed, and it is read first - so an account the server
        // had just reported unverified went on being let through for the whole
        // browser session. Whatever the server last said is what is kept.
        sessionStorage.removeItem('emailVerified');
      }
    } catch {
      // Private windows and blocked storage: the in-memory flag still holds
      // for this tab, and the server is asked again on the next one.
    }
  }

  private static readonly missingEndpointsKey = 'sewili.missingEndpoints';
  private static readonly missingEndpointTtlMs = 10 * 60 * 1000;

  /** Held in memory as well, for a browser that refuses localStorage. */
  private readonly missingEndpoints = new Map<string, number>();

  /**
   * Whether the auth API recently answered 404 for this endpoint.
   *
   * Two-factor sign-in and email verification are written into the website
   * ahead of the auth API. Until it has them, asking from every tab and every
   * page only fills the console with the same 404, so a 404 is remembered for
   * the whole browser and nothing asks again until it expires.
   *
   * Ten minutes, not half a day. The memo is only ever wrong in one direction:
   * it says a feature is absent, and while it stands the verification lock and
   * the two-factor reminder are both switched off. Half a day meant deploying
   * the endpoints left every browser that had already asked un-gated until the
   * next morning, with no way to clear it from our side. Ten minutes still
   * spares the console within a session, and puts a deploy into effect on its
   * own. Signing out clears it with the rest of storage.
   */
  isEndpointMissing(name: string): boolean {
    const now = Date.now();
    const inMemory = this.missingEndpoints.get(name);

    if (inMemory && inMemory > now) {
      return true;
    }

    try {
      const stored = JSON.parse(localStorage.getItem(AuthLoginService.missingEndpointsKey) || '{}');
      const until = Number(stored?.[name] ?? 0);

      // Clamped to the current lifetime, not just checked against now.
      //
      // The stored value is an absolute time, so shortening the TTL does
      // nothing for a browser that already holds a memo written under the old
      // one - it would go on claiming the feature is absent for the rest of
      // its original half day, which is exactly the blind spot the shorter
      // TTL was meant to close. Anything reaching further ahead than the
      // current lifetime allows was written by an older build, and is treated
      // as expired.
      return until > now && until <= now + AuthLoginService.missingEndpointTtlMs;
    } catch {
      return false;
    }
  }

  markEndpointMissing(name: string): void {
    const until = Date.now() + AuthLoginService.missingEndpointTtlMs;
    this.missingEndpoints.set(name, until);

    try {
      const stored = JSON.parse(localStorage.getItem(AuthLoginService.missingEndpointsKey) || '{}') || {};
      stored[name] = until;
      localStorage.setItem(AuthLoginService.missingEndpointsKey, JSON.stringify(stored));
    } catch {
      // The in-memory copy still covers this page load.
    }
  }

  /**
   * Whether the signed-in account may go anywhere but the verification page.
   *
   * Asked by the guard on every navigation, so a remembered yes answers without
   * a round trip. Anything else asks the server, because the alternative is
   * trapping a verified person on a page they have already finished with.
   */
  async isEmailVerified(): Promise<boolean> {
    if (this.emailVerified === true) {
      return true;
    }

    try {
      if (sessionStorage.getItem('emailVerified') === 'true') {
        this.emailVerified = true;
        return true;
      }
    } catch {
      // ignored - fall through to the server
    }

    // A server without email verification has nothing to verify against.
    //
    // Answered without recording it anywhere. The memo is short and expires on
    // its own, so the first navigation after the endpoints are deployed asks
    // the server again. Setting emailVerified here instead - which is what
    // this did - outlived the memo completely: it is checked before it, and
    // holds for the whole page load, so the lock stayed off long after the
    // server could answer.
    if (this.isEndpointMissing('emailVerificationStatus')) {
      return true;
    }

    return new Promise<boolean>((resolve) => {
      this.emailVerificationStatus().subscribe({
        next: (response) => {
          const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? {};
          const verified = content.verified === true;

          this.markEmailVerified(verified);
          resolve(verified);
        },

        // The check itself failed - a network blip, the API restarting. Letting
        // them through is the safer error: the API refuses whatever they try
        // next on its own, whereas locking everyone out of the whole site
        // because one status call failed is an outage.
        error: (error) => {
          // A server without email verification answers 404: there is nothing
          // to verify against, so this navigation is allowed and the endpoint
          // is noted as missing, which keeps the guard from asking again on
          // every navigation and collecting a 404 each time.
          //
          // Noted, but not written down as a real yes. markEmailVerified(true)
          // here put "verified" into sessionStorage, where it is read before
          // the memo and lasts the whole browser session - so an account that
          // had never confirmed anything went on being treated as verified
          // even once the server could say otherwise. The memo alone is
          // enough, and it expires.
          if (error?.status === 404) {
            this.markEndpointMissing('emailVerificationStatus');
          }

          resolve(true);
        }
      });
    });
  }

  addAgentToUser(model: AddAgentToUserRequest): Observable<any> {
    return this.http.post(this.baseUrl + 'addAgentToUser', model, { withCredentials: true });
  }

  loggedIn() {
    if (isPlatformBrowser(this.platformId)) {
      return localStorage.getItem('isLoggedIn') == 'true'
        || sessionStorage.getItem('isLoggedIn') == 'true';
    }
    return false;
  }

  serverLoggedIn(): Promise<boolean> {
    //Check if the value is already cached
    if (isPlatformBrowser(this.platformId)) {
      if (this.isForcedLoggedOut()) {
        localStorage.setItem('isLoggedIn', 'false');
        sessionStorage.setItem('isLoggedIn', 'false');
        return Promise.resolve(false);
      }

      if (localStorage.getItem('isLoggedIn') == 'true' || sessionStorage.getItem('isLoggedIn') == 'true') {
        return Promise.resolve(true);
      }

      if (this.serverLoggedInRequest) {
        return this.serverLoggedInRequest;
      }

      this.serverLoggedInRequest = new Promise<boolean>((resolve) => {
        this.rawHttp
          .get<any>(this.baseUrl + 'IsLoggedIn', { withCredentials: true })
          .subscribe({
            next: (currentData) => {
              const isLoggedIn = this.normalizeLoggedInResponse(currentData);
              localStorage.setItem('isLoggedIn', isLoggedIn.toString());
              sessionStorage.setItem('isLoggedIn', isLoggedIn.toString());
              this.markForcedLoggedOut(!isLoggedIn);
              resolve(isLoggedIn);
            },
            error: () => {
              localStorage.setItem('isLoggedIn', 'false');
              sessionStorage.setItem('isLoggedIn', 'false');
              this.markForcedLoggedOut(true);
              resolve(false);
            }
          });
      }).finally(() => {
        this.serverLoggedInRequest = null;
      });

      return this.serverLoggedInRequest ?? Promise.resolve(false);
    }
    return Promise.resolve(false);
  }

  // emitCartInfo(): void {
  //   this.cartViewService.updateCount(true);
  // }
  logout() {
    return this.rawHttp.post(this.baseUrl + 'Logout', {}, { withCredentials: true });
  }

  clearClientAuthState(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.clear();
    localStorage.clear();

    // The in-memory copy too. clear() above only empties storage, and this
    // service outlives a sign-out within one page load - so the next person to
    // sign in on this tab would inherit the previous account's yes.
    this.emailVerified = null;
    this.mfaComplete = null;
    this.missingEndpoints.clear();

    sessionStorage.setItem('isLoggedIn', 'false');
    localStorage.setItem('isLoggedIn', 'false');
    this.markForcedLoggedOut(true);
    this.clearBrowserCookies();
    this.emitAuthStateChanged(false);
  }

  getStoredRentalApplications(): any[] {
    if (!isPlatformBrowser(this.platformId)) {
      return [];
    }

    const raw = localStorage.getItem(this.rentalApplicationsStorageKey)
      || sessionStorage.getItem(this.rentalApplicationsStorageKey);

    if (!raw) {
      return [];
    }

    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  setPostLoginRedirectUrl(returnUrl: string | null | undefined): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const normalized = String(returnUrl || '').trim();
    if (!normalized) {
      localStorage.removeItem(this.postLoginRedirectStorageKey);
      sessionStorage.removeItem(this.postLoginRedirectStorageKey);
      return;
    }

    localStorage.setItem(this.postLoginRedirectStorageKey, normalized);
    sessionStorage.setItem(this.postLoginRedirectStorageKey, normalized);
  }

  getPostLoginRedirectUrl(): string | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    const value = localStorage.getItem(this.postLoginRedirectStorageKey)
      || sessionStorage.getItem(this.postLoginRedirectStorageKey);
    return value && value.trim() ? value.trim() : null;
  }

  consumePostLoginRedirectUrl(): string | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    const value = this.getPostLoginRedirectUrl();
    localStorage.removeItem(this.postLoginRedirectStorageKey);
    sessionStorage.removeItem(this.postLoginRedirectStorageKey);
    return value;
  }

  //   tokenExpired(token: string) {
  //     return this.jwtHelperService.isTokenExpired(token);
  //   }
  getRoles(): string[] {
    if (isPlatformBrowser(this.platformId)) {
      const encryptedRoles = localStorage.getItem('Availability')
        || sessionStorage.getItem('Availability');

      if (!encryptedRoles) return [];

      try {
        const decryptedRoles = this.encryptionService.decrypt(encryptedRoles);
        if (!decryptedRoles || !String(decryptedRoles).trim()) {
          return [];
        }

        const parsedRoles = JSON.parse(decryptedRoles);
        return this.normalizeRoles(parsedRoles);
      } catch {
        return this.normalizeRoles(encryptedRoles);
      }
    }
    return [];
  }

  getUserRoles(): Promise<string[] | undefined> {
    let loggedIn = this.loggedIn();
    let localStorageValues = this.getRoles();
    if (loggedIn && localStorageValues) {
      return new Promise((resolve, reject) => {
        resolve(localStorageValues);
      });
    }
    if (loggedIn) {
      return new Promise((resolve, reject) => {
        this.userService.getuserRoles().subscribe(
          (roles) => {
            if (
              roles &&
              roles.responseBody &&
              roles.responseBody.content.length > 0
            ) {
              const normalizedRoles = this.normalizeRoles(roles.responseBody.content);
              this.setRoles(normalizedRoles);
              resolve(normalizedRoles); // Resolve when roles are available
            } else {
              reject('No roles found');
            }
          },
          (error) => {
            reject(error); // Reject if there's an error in the API call
          }
        );
      });
    }
    return Promise.resolve(undefined);
  }
  setRoles(roles: unknown) {
    const normalizedRoles = this.normalizeRoles(roles);
    const encryptedRoles = this.encryptionService.encrypt(
      JSON.stringify(normalizedRoles)
    );
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('Availability', encryptedRoles);
      sessionStorage.setItem('Availability', encryptedRoles);
    }
  }

  private extractRolesFromLoginResponse(response: any): string[] {
    return this.normalizeRoles([
      response?.user?.userRoles,
      response?.userRoles,
      response?.roles,
      response?.user?.roles,
      response?.user?.Roles,
    ]);
  }

  private normalizeRoles(value: unknown): string[] {
    const roles: string[] = [];

    const collect = (item: unknown) => {
      if (item == null) {
        return;
      }

      if (Array.isArray(item)) {
        item.forEach(collect);
        return;
      }

      if (typeof item === 'string' || typeof item === 'number') {
        String(item)
          .split(',')
          .map((role) => role.trim().toLowerCase())
          .filter(Boolean)
          .forEach((role) => roles.push(role));
        return;
      }

      if (typeof item === 'object') {
        const roleObject = item as Record<string, unknown>;
        collect(roleObject['role']);
        collect(roleObject['roles']);
        collect(roleObject['Role']);
        collect(roleObject['Roles']);
        collect(roleObject['name']);
      }
    };

    collect(value);
    return [...new Set(roles)];
  }

  private normalizeLoggedInResponse(currentData: any): boolean {
    if (typeof currentData === 'boolean') {
      return currentData;
    }

    if (currentData && typeof currentData === 'object') {
      const direct = currentData.isLoggedIn ?? currentData.IsLoggedIn;
      if (typeof direct === 'boolean') {
        return direct;
      }

      const content = currentData.responseBody?.content ?? currentData.ResponseBody?.Content;
      if (typeof content === 'boolean') {
        return content;
      }
    }

    return String(currentData ?? '').toLowerCase() === 'true';
  }

  private normalizeBooleanLike(value: unknown): boolean | undefined {
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'true') {
      return true;
    }

    if (normalized === 'false') {
      return false;
    }

    return undefined;
  }

  private resolveTenantIdFromOnboardingResponse(response?: unknown, fallbackTenantId?: string | null): string {
    const fallback = String(fallbackTenantId || '').trim();
    const responseObject = response && typeof response === 'object'
      ? (response as Record<string, unknown>)
      : null;

    const fromResponse = this.extractTenantId(
      responseObject,
      responseObject?.['responseBody'],
      responseObject?.['ResponseBody'],
      responseObject?.['content'],
      responseObject?.['Content'],
      (responseObject?.['responseBody'] as Record<string, unknown> | undefined)?.['content'],
      (responseObject?.['ResponseBody'] as Record<string, unknown> | undefined)?.['Content'],
      responseObject?.['user'],
      responseObject?.['User']
    );

    return fromResponse || fallback;
  }

  private isSocialLoginModel(model: any): boolean {
    if (model == null) {
      return true;
    }

    const normalizedProvider = String(model?.provider || '').trim().toLowerCase();
    return normalizedProvider === 'google' || normalizedProvider === 'facebook';
  }

  private getStoredAuthUser(): Record<string, unknown> | null {
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    const parseUser = (raw: string | null): Record<string, unknown> | null => {
      if (!raw) {
        return null;
      }

      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    };

    return parseUser(localStorage.getItem('authUser'))
      || parseUser(sessionStorage.getItem('authUser'));
  }

  private extractTenantId(...sources: unknown[]): string {
    for (const source of sources) {
      if (!source || typeof source !== 'object') {
        continue;
      }

      const candidate = source as Record<string, unknown>;
      const tenantId = this.firstNonEmptyString(
        candidate['tenantId'],
        candidate['tenantID'],
        candidate['tenantid'],
        candidate['TenantId'],
        candidate['TenantID']
      );

      if (tenantId) {
        return tenantId;
      }
    }

    return '';
  }

  private extractUserCode(...sources: unknown[]): string {
    for (const source of sources) {
      if (!source || typeof source !== 'object') {
        continue;
      }

      const candidate = source as Record<string, unknown>;
      const userCode = this.firstNonEmptyString(
        candidate['userCode'],
        candidate['UserCode']
      );

      if (userCode) {
        return userCode;
      }
    }

    return '';
  }

  private isEmptyTenantId(tenantId: string | null | undefined): boolean {
    return String(tenantId || '').trim().toLowerCase() === this.emptyTenantId;
  }

  private firstNonEmptyString(...values: unknown[]): string {
    for (const value of values) {
      const normalized = String(value ?? '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return '';
  }

  private clearBrowserCookies(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const hostname = window.location.hostname;
    const hostnameParts = hostname.split('.').filter(Boolean);
    const domains: string[] = [''];

    for (let index = 0; index < hostnameParts.length; index++) {
      domains.push(`.${hostnameParts.slice(index).join('.')}`);
      domains.push(hostnameParts.slice(index).join('.'));
    }

    const domainSet = [...new Set(domains)];
    const cookies = document.cookie ? document.cookie.split(';') : [];
    for (const cookie of cookies) {
      const equalsIndex = cookie.indexOf('=');
      const name = (equalsIndex > -1 ? cookie.slice(0, equalsIndex) : cookie).trim();
      if (name) {
        for (const domain of domainSet) {
          const domainPart = domain ? `; domain=${domain}` : '';
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=/${domainPart}`;
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=/; SameSite=Lax${domainPart}`;
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=/; SameSite=None; Secure${domainPart}`;
        }
      }
    }
  }

  private isForcedLoggedOut(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    return localStorage.getItem(this.forceLoggedOutStorageKey) === 'true'
      || sessionStorage.getItem(this.forceLoggedOutStorageKey) === 'true';
  }

  private markForcedLoggedOut(isForcedLoggedOut: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const value = isForcedLoggedOut ? 'true' : 'false';
    localStorage.setItem(this.forceLoggedOutStorageKey, value);
    sessionStorage.setItem(this.forceLoggedOutStorageKey, value);
  }

  private emitAuthStateChanged(isLoggedIn: boolean): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    window.dispatchEvent(
      new CustomEvent('auth-state-changed', { detail: { isLoggedIn } })
    );
    localStorage.setItem(
      this.authStateChangeStorageKey,
      `${Date.now()}:${isLoggedIn ? '1' : '0'}`
    );
  }
  getUserAllowed(requiredRole: any, isLoggedin: boolean = false): boolean {
    let isAllowed: boolean = false;
    if (isLoggedin == true) {
      this.userService.getuserRoles().subscribe((roles) => {
        if (roles.responseBody.content.includes(requiredRole)) {
          isAllowed = true;
        } else {
          isAllowed = false;
        }
      });
      if (!isAllowed) {
        return false;
      }

      return isAllowed;
    } else {
      return false;
    }
  }

  async isRoleMatch(allowedRoles: string | string[]): Promise<boolean> {
    try {
      const roles = await this.getUserRoles();

      // If roles is empty or null, return false
      if (!roles) return false;

      // Convert roles to array if it's a single value
      const userRoles = this.normalizeRoles(roles);

      // Convert allowedRoles to array if it's a single value
      const allowedRolesArray = this.normalizeRoles(allowedRoles);

      // Check if any of the allowed roles exist in user roles
      const isMatch = allowedRolesArray.some((role) =>
        userRoles.includes(role)
      );

      return isMatch;
    } catch (error) {
      console.error('Error checking roles:', error);
      return false;
    }
  }

  isRoleAdmin(token: string): boolean {
    if (!token) {
      return false;
    }
    let isMatch = false;
    let allowedRoles = ['Basic'];
    const userRoles = Array.isArray(allowedRoles)
      ? (allowedRoles as Array<string>)
      : allowedRoles;
    if (userRoles && Array.isArray(userRoles)) {
      userRoles.forEach((element) => {
        if (userRoles && userRoles.includes(element)) {
          isMatch = true;
          return;
        }
      });
    } else if (userRoles && userRoles == 'Admin') {
      isMatch = true;
      return false;
    }
    return isMatch;
  }

  getNavbarTitles(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl +
        'GetLocalizedNavBar/?culture=' +
        localStorage.getItem('preferredLanguage')
    );
  }

  updateFirstTimeLogin(): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl + 'user/updateFirstTimeLogin/' + this.decodedToken.nameid
    );
  }

  getLocationInfoFromIP(ip: string): Observable<ResponseModel> {
    return this.http.get<ResponseModel>(
      this.baseUrl + 'GetLocationInfoFromIP?ipAddress=' + ip
    );
  }
}
