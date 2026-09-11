import { Component, OnInit } from '@angular/core';
import { LoginModel, SocialLoginModel } from '../../../shared/models/login.model';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { User } from '../../../shared/models/user.model';
import { catchError, Subscription, tap, throwError } from 'rxjs';
import { AuthLoginService } from '../auth.service';
import { UserService } from '../../user-profile/user.service';
import { GlobalService } from '../../../shared/common/global.service';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalone-imports';
import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FacebookLoginProvider,
  GoogleSigninButtonModule,
  SocialAuthService,
  SocialUser,
} from '@abacritt/angularx-social-login';
import { ToastrService } from 'ngx-toastr';
import { environment } from '../../../../environments/environment';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  imports: [
    CommonModule,ReactiveFormsModule,
    GoogleSigninButtonModule,
    RouterLink, TranslatePipe],
  styleUrls: ['./login.component.css'],
})
export class LoginComponent implements OnInit {
  model!: LoginModel;
  loginForm!: FormGroup;
  userData: any[] = [];
  resultMessage!: string;
  requestedUser!: User;
  socialModel!: SocialLoginModel;
  isSubmit = false;
  isSocialSubmit = false;
  date: any;
  returnUrl = '';

  /** Reveals the password field, for somebody typing a long one on a phone. */
  showPassword = false;
  private subscription = new Subscription();
  private handledSocialUserKey: string | null = null;
  private awaitingGoogleAuth = false;
  constructor(
    private authService: AuthLoginService,
    private toastr: ToastrService,
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private socialAuthService: SocialAuthService,
    private userService: UserService,
    //private signalRService: SignalRService,
    //private recaptchaV3Service: ReCaptchaV3Service,
    private globalService: GlobalService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  ngOnInit() {
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();
    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);

    if (this.authService.loggedIn()) {
      this.authService.redirectLoggedInUser(this.returnUrl || null);
      return;
    }

    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],

      // "Don't ask for a code on this device again." Off by default: silence
      // means the challenge every time, which is the safe reading. Only read
      // by the server when the account has an authenticator.
      rememberDevice: [false],
    });

    this.subscription.add(
      this.socialAuthService.authState.subscribe((user) => {
        if (!user || String(user.provider || '').toUpperCase() !== 'GOOGLE') {
          return;
        }

        if (!this.awaitingGoogleAuth) {
          return;
        }

        const userKey = `${user.provider}:${user.id}:${user.idToken || user.authToken || ''}`;
        if (this.handledSocialUserKey === userKey) {
          return;
        }

        this.handledSocialUserKey = userKey;
        this.handleSocialUser(user, 'Google');
      })
    );
  }

  // loginWithCaptcha(): void {
  //   this.subscription = this.recaptchaV3Service
  //     .execute('OnSubmit')
  //     .subscribe((token: any) => console.log(token));
  // }

  login(event: Event) {
    event.preventDefault();
    this.loginForm.markAllAsTouched();
    if (this.loginForm.invalid) {
      return;
    }

    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);
    console.log('Login');
    this.isSubmit = true;

    this.toastr.success('login in progress');
    console.log(JSON.stringify(this.loginForm.value));
    this.authService.login(this.loginForm.value).subscribe({
      next: (response: any) => {
        // A password alone is not a sign-in for an account with a second
        // factor. Saying "login success" here and then showing a code prompt
        // reads as the site changing its mind.
        if (response?.mfaRequired === true) {
          this.isSubmit = false;
          return;
        }

        this.toastr.success('Login success!');
      },
      error: (error: any) => {
        this.isSubmit = false;
        const errorMessage = this.getLoginErrorMessage(error);
        this.toastr.error(errorMessage || 'Login failed. Please try again.');
      },
      complete: () => {
        console.log('Login observable completed');
      },
    });
  }

  private getLoginErrorMessage(error: any): string {
    const responseBody = error?.error?.ResponseBody || error?.error?.responseBody || {};
    const responseContent = String(
      responseBody?.Content ||
      responseBody?.content ||
      responseBody?.Description ||
      responseBody?.description ||
      ''
    ).trim();
    if (responseContent !== '') {
      return responseContent;
    }

    const errorMessage = String(error?.message || '').trim();
    if (errorMessage) {
      return errorMessage;
    }

    return 'Login failed. Please try again.';
  }

  public ngOnDestroy() {
    this.subscription.unsubscribe();
  }
  loggedIn() {
    return this.authService.loggedIn();
  }

  logout() {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem('token');
    }
    //this.alertify.message('logged out');
    //this.signalRService.stopHubConnection();
  }

  // OnSubmit(loginForm: any) {
  //   this.isSubmit = true;
  //   this.authService.login(loginForm.value).subscribe(
  //     () => {
  //       //this.alertify.success('login success!');
  //     },
  //     (error: any) => {
  //       this.isSubmit = false;
  //       //this.alertify.error(error.message);
  //     },
  //     () => {
  //       (<any>this.router).navigate(['/userhome']);
  //     }
  //   );
  // }

  socialSignIn(socialPlatform: string) {
    let socialPlatformProvider = '';
    let provider = '';

    if (socialPlatform === 'facebook') {
      if (!environment.facebookAppId) {
        this.toastr.error('Facebook login is not configured yet.');
        return;
      }
      socialPlatformProvider = FacebookLoginProvider.PROVIDER_ID;
      provider = 'Facebook';
    } else if (socialPlatform === 'google') {
      this.isSocialSubmit = true;
      this.authService.setPostLoginRedirectUrl(this.returnUrl || null);
      this.awaitingGoogleAuth = true;
      this.handledSocialUserKey = null;
      return;
    }

    if (!socialPlatformProvider) {
      return;
    }

    this.isSocialSubmit = true;
    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);

    this.socialAuthService
      .signIn(socialPlatformProvider)
      .then((userData: SocialUser) => {
        this.handleSocialUser(userData, provider as 'Facebook');
      })
      .catch((error) => {
        console.error('Social sign-in failed:', error);
        this.toastr.error('Social login was cancelled or failed. Check browser console for details.');
        this.isSocialSubmit = false;
        this.awaitingGoogleAuth = false;
      });
  }

  handleGoogleButtonClick(): void {
    this.isSocialSubmit = true;
    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);
    this.awaitingGoogleAuth = true;
    this.handledSocialUserKey = null;
  }

  private handleSocialUser(userData: SocialUser, provider: 'Google' | 'Facebook'): void {
    const socialName = String(userData.name || '').trim();
    const [firstName, ...lastNameParts] = socialName.split(' ').filter(Boolean);
    const idToken = String(userData.idToken || userData.authToken || '').trim();

    if (!idToken) {
      this.toastr.error('Unable to get social login token. Please try again.');
      this.isSocialSubmit = false;
      this.awaitingGoogleAuth = false;
      return;
    }

    this.isSocialSubmit = true;
    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);

    this.authService.socialLogin({
      idToken,
      provider,
      email: String(userData.email || '').trim(),
      name: socialName,
      firstName: firstName || '',
      lastName: lastNameParts.join(' '),
      image: String(userData.photoUrl || '').trim(),
    }).subscribe({
      next: (response) => {
        if (response?.isNewUser && response?.setPasswordToken) {
          const fallbackUsername = this.buildFallbackUsername(
            String(userData.email || '').trim(),
            socialName
          );

          this.authService.setPendingSocialUserProfile({
            userCode: String(response?.['user']?.['userCode'] || '').trim(),
            username: fallbackUsername,
            email: String(userData.email || '').trim(),
            firstName: firstName || '',
            lastName: lastNameParts.join(' '),
            name: socialName,
            provider,
          });

          this.router.navigate(['/auth-social-set-password'], {
            queryParams: {
              token: response.setPasswordToken,
              returnUrl: this.returnUrl || null,
            },
          });
          return;
        }

        this.toastr.success('Login success!');
      },
      error: (error) => {
        console.error('SocialLogin API failed:', error);
        this.toastr.error('Social login failed.');
        this.isSocialSubmit = false;
        this.awaitingGoogleAuth = false;
      },
      complete: () => {
        this.isSocialSubmit = false;
        this.awaitingGoogleAuth = false;
      },
    });
  }

  private buildFallbackUsername(email: string, fullName: string): string {
    const emailPrefix = String(email || '').split('@')[0]?.trim();
    if (emailPrefix) {
      return emailPrefix;
    }

    const fromName = String(fullName || '').toLowerCase().replace(/[^a-z0-9]/g, '').trim();
    if (fromName) {
      return fromName;
    }

    return `user${Date.now()}`;
  }

  customLogin(model: any) {
    this.authService.login(model).subscribe(
      (response: any) => {
        if (response == false) {
          (<any>this.router).navigate(['/home']);
          //this.alertify.success('login success!');
        }
      },
      (error: any) => {
        //this.alertify.error(error.message);
      },
      () => {}
    );
  }

  isAuthenticated(token: any) {
    return true; //this.authService.tokenExpired(token);
  }

  generatePassword(): string {
    const length = 12;
    const charset =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+';

    let password = '';
    for (let i = 0, n = charset.length; i < length; ++i) {
      password += charset.charAt(Math.floor(Math.random() * n));
    }

    return password;
  }
}
