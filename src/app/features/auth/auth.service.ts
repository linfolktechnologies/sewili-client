import { Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';
import { DeviceInfo, SocialLoginModel } from '../../shared/models/login.model';
import { HttpClient } from '@angular/common/http';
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

@Injectable({
  providedIn: 'root',
})
export class AuthLoginService {
  baseUrl = environment.authUrl + 'auth/';
  public decodedToken: any;
  socialModel!: SocialLoginModel;
  constructor(
    private http: HttpClient,
    private ipService: IpServiceService,
    private router: Router,
    //private jwtHelperService: JwtHelperService, // Inject instead of creating manually
    private commonService: CommonService,
    private userService: UserService,
    private globalService: GlobalService,
    private encryptionService: EncryptionService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  login(model: any) {
    let deviceInfo = {} as DeviceInfo;
    //deviceInfo.iPAddress = this.ipService.getIPAddress();
    model.device = deviceInfo;
    return this.http
      .post(this.baseUrl + 'loginKC', model, { withCredentials: true })
      .pipe(
        map((response: any) => {
          if (response) {
            const user = response.user;
            if (response.isLoggedIn == true) {
              //window.isLoggedIn = true;
              if (isPlatformBrowser(this.platformId)) {
                sessionStorage.setItem('isLoggedIn', 'true');
              }
              if (user) {
                //localStorage.setItem("token", response.token);
                // this.decodedToken = this.jwtHelperService.decodeToken(
                //   response.token
                // );
                //sessionStorage.setItem("id", this.decodedToken.nameid);
                //localStorage.setItem("nameid", this.decodedToken.nameid);
                this.setRoles(user.roles);
                if (isPlatformBrowser(this.platformId)) {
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
                  localStorage.setItem(
                    'isFirstTimeLogin',
                    String(user.isFirstTimeLogin ?? false)
                  );
                }

                //localStorage.setItem('Languages', user.Languages);
                // localStorage.setItem(
                //   'preferredLanguage',
                //   this.commonService.GetLanguageString(
                //     parseInt(user.preferredLanguage)
                //   )
                // ),
                //   localStorage.setItem(
                //     'UserLanguages',
                //     user.userLanguages
                //       .map((language: { languageId: any }) => language.languageId)
                //       .join(', ')
                //   );
                //localStorage.setItem('userData', response.cart.id);
                // localStorage.setItem(
                //   'cartCount',
                //   response.cart.cartItems == null
                //     ? 0
                //     : response.cart.cartItems.length
                // );
                //this.signalRService.createHubConnection(response.token);
              }
              (<any>this.router).navigate(['/home']);
            } else if (model.token != null) {
              if (isPlatformBrowser(this.platformId)) {
                localStorage.setItem('RegisterInfo', JSON.stringify(model));
              }
              (<any>this.router).navigate(['/userinfo']);
            }

            //this.emitCartInfo();
          }
        })
      );
  }

  register(model: any) {
    return this.http.post(this.baseUrl + 'registerKC', model);
  }

  loggedIn() {
    if (isPlatformBrowser(this.platformId)) {
      return sessionStorage.getItem('isLoggedIn') == 'true';
    }
    return false;
  }

  serverLoggedIn(): Promise<boolean> {
    //Check if the value is already cached
    if (isPlatformBrowser(this.platformId)) {
      if (sessionStorage.getItem('isLoggedIn') == 'true') {
        return Promise.resolve(true);
      } else {
        // If not cached, make the API call and cache the result
        return new Promise((resolve, reject) => {
          this.http.get<boolean>(this.baseUrl + 'IsLoggedIn').subscribe(
            (currentData) => {
              sessionStorage.setItem('isLoggedIn', currentData.toString());
              resolve(currentData);
            },
            (error) => {
              reject(error);
            }
          );
        });
      }
    }
    return Promise.resolve(false);
  }

  // emitCartInfo(): void {
  //   this.cartViewService.updateCount(true);
  // }
  logout() {
    return this.http.post(this.baseUrl + 'Logout', {}, { withCredentials: true });
  }

  clearClientAuthState(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    sessionStorage.removeItem('isLoggedIn');
    sessionStorage.removeItem('Availability');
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
  }

  //   tokenExpired(token: string) {
  //     return this.jwtHelperService.isTokenExpired(token);
  //   }
  getRoles(): string[] {
    if (isPlatformBrowser(this.platformId)) {
      const encryptedRoles = sessionStorage.getItem('Availability');

      if (!encryptedRoles) return [];

      try {
        const decryptedRoles = this.encryptionService.decrypt(encryptedRoles);
        if (!decryptedRoles || !String(decryptedRoles).trim()) {
          return [];
        }

        const parsedRoles = JSON.parse(decryptedRoles);
        return Array.isArray(parsedRoles) ? parsedRoles : [];
      } catch {
        return [];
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
              this.setRoles(roles.responseBody.content);
              resolve(roles.responseBody.content); // Resolve when roles are available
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
  setRoles(roles: string[]) {
    const encryptedRoles = this.encryptionService.encrypt(
      JSON.stringify(roles)
    );
    if (isPlatformBrowser(this.platformId)) {
      sessionStorage.setItem('Availability', encryptedRoles);
    }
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
      const userRoles = Array.isArray(roles) ? roles : [roles];

      // Convert allowedRoles to array if it's a single value
      const allowedRolesArray = Array.isArray(allowedRoles)
        ? allowedRoles
        : [allowedRoles];

      // Check if any of the allowed roles exist in user roles
      const isMatch = allowedRolesArray.some((role) =>
        userRoles.includes(role.toString())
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
