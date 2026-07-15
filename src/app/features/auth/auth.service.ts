import { Injectable } from '@angular/core';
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

export interface SocialLoginRequest {
  idToken: string;
  provider: 'Google' | 'Facebook';
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  image?: string;
}

export interface SocialLoginResponse {
  isNewUser?: boolean | string;
  setPasswordToken?: string;
  isLoggedIn?: boolean;
  [key: string]: any;
}

export interface PendingSocialUserProfile {
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  provider?: 'Google' | 'Facebook';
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

  socialLogin(model: SocialLoginRequest): Observable<SocialLoginResponse> {
    return this.http
      .post<SocialLoginResponse>(this.baseUrl + 'SocialLogin', model, { withCredentials: true })
      .pipe(
        map((response: SocialLoginResponse) => {
          const normalizedIsNewUser = this.normalizeBooleanLike(response?.isNewUser);
          const normalizedResponse: SocialLoginResponse = {
            ...(response || {}),
            isNewUser: normalizedIsNewUser,
          };

          if (normalizedIsNewUser === false) {
            this.handleLoginResponse(normalizedResponse, null);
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
    return this.http.post(this.baseUrl + 'setPassword', model, { withCredentials: true });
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

  private handleLoginResponse(response: any, model: any): void {
    if (!response) {
      return;
    }

    const user = response.user;
    if (response.isLoggedIn == true) {
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('isLoggedIn', 'true');
        sessionStorage.setItem('isLoggedIn', 'true');
        this.markForcedLoggedOut(false);

        const accessToken = String(
          response.accessToken ?? response.token ?? response.id_token ?? ''
        ).trim();
        if (accessToken) {
          localStorage.setItem('token', accessToken);
          sessionStorage.setItem('token', accessToken);
        }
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
      }

      this.emitAuthStateChanged(true);
      const redirectUrl = this.consumePostLoginRedirectUrl() || '/home';
      this.router.navigateByUrl(redirectUrl);
      return;
    }

    if (model?.token != null) {
      if (isPlatformBrowser(this.platformId)) {
        localStorage.setItem('RegisterInfo', JSON.stringify(model));
      }
      (<any>this.router).navigate(['/userinfo']);
    }
  }

  register(model: any) {
    return this.http.post(this.baseUrl + 'registerKC', model);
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

    sessionStorage.setItem('isLoggedIn', 'false');
    sessionStorage.removeItem('Availability');
    localStorage.setItem('isLoggedIn', 'false');
    localStorage.removeItem('Availability');
    this.markForcedLoggedOut(true);
    localStorage.removeItem('documentId');
    localStorage.removeItem('userName');
    localStorage.removeItem('userImage');
    localStorage.removeItem('firstName');
    localStorage.removeItem('lastName');
    localStorage.removeItem('fullName');
    localStorage.removeItem('email');
    localStorage.removeItem('phone');
    localStorage.removeItem('authUser');
    localStorage.removeItem('isFirstTimeLogin');
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
    localStorage.removeItem(this.rentalApplicationsStorageKey);
    sessionStorage.removeItem(this.rentalApplicationsStorageKey);
    localStorage.removeItem(this.postLoginRedirectStorageKey);
    sessionStorage.removeItem(this.postLoginRedirectStorageKey);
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

  private clearBrowserCookies(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const cookies = document.cookie ? document.cookie.split(';') : [];
    for (const cookie of cookies) {
      const equalsIndex = cookie.indexOf('=');
      const name = (equalsIndex > -1 ? cookie.slice(0, equalsIndex) : cookie).trim();
      if (name) {
        document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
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
