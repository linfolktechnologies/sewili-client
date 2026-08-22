import { CommonModule } from '@angular/common';
import { Component, Inject, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackToHomeComponent } from '../../../shared/widgets/back-to-home/back-to-home.component';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth.service';
import { FacebookLoginProvider, GoogleSigninButtonModule, SocialAuthService, SocialUser } from '@abacritt/angularx-social-login';
import { UserService } from '../../user-profile/user.service';
import { GlobalService } from '../../../shared/common/global.service';
import { environment } from '../../../../environments/environment';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, BackToHomeComponent, GoogleSigninButtonModule, RouterLink, TranslatePipe],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  date: any;
  registerForm!: FormGroup;
  isSocialSubmit = false;
  returnUrl = '';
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
  ngOnInit(): void {
    //Called after the constructor, initializing input properties, and the first call to ngOnChanges.
    //Add 'implements OnInit' to the class.
    this.date = new Date().getFullYear();
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();
    this.registerForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],
    });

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
    });
  }

  socialSignIn(socialPlatform: string): void {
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

    this.socialAuthService.signIn(socialPlatformProvider)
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
  

}
