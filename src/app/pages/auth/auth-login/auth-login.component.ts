import { FacebookLoginProvider, GoogleSigninButtonModule, SocialAuthService, SocialUser } from '@abacritt/angularx-social-login';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, Inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import * as feather from 'feather-icons';
import { GlobalService } from '../../../shared/common/global.service';
import { UserService } from '../../../features/user-profile/user.service';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../../../features/auth/auth.service';
import { Subscription } from 'rxjs';
import { LoginModel, SocialLoginModel } from '../../../shared/models/login.model';
import { User } from '../../../shared/models/user.model';
import { environment } from '../../../../environments/environment';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-auth-login',
  standalone: true,
  imports: [
    CommonModule,ReactiveFormsModule,
    GoogleSigninButtonModule,
    RouterLink, TranslatePipe],
  templateUrl: './auth-login.component.html',
  styleUrl: './auth-login.component.scss'
})

export class AuthLoginComponent implements
  OnInit, AfterViewInit, OnDestroy {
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
  private subscription = new Subscription();
  private handledSocialUserKey: string | null = null;
  private awaitingGoogleAuth = false;
  constructor(
    private authService: AuthLoginService,
    private toastr: ToastrService,
    private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private socialAuthService: SocialAuthService,
    private userService: UserService,
    //private signalRService: SignalRService,
    //private recaptchaV3Service: ReCaptchaV3Service,
    private globalService: GlobalService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) {}

  ngAfterViewInit(): void {
    feather.replace();
  }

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
    console.log('Login');
    this.isSubmit = true;
    this.authService.setPostLoginRedirectUrl(this.returnUrl || null);

    this.toastr.success('login in progress');
    console.log(JSON.stringify(this.loginForm.value));
    this.authService.login(this.loginForm.value).subscribe({
      next: () => {
        this.toastr.success('Login success!');
        console.log(this.loginForm.value);
      },
      error: (error: any) => {
        this.isSubmit = false;
        // this.alertify.error(error.message);
      },
      complete: () => {
        console.log('Login observable completed');
      },
    });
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