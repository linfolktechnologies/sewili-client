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
  GoogleLoginProvider,
  SocialAuthService,
} from '@abacritt/angularx-social-login';
import { ToastrService } from 'ngx-toastr';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  imports: [
    CommonModule,ReactiveFormsModule,
    RouterLink
  ],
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
  date: any;
  returnUrl = '';
  private subscription!: Subscription;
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
      this.router.navigateByUrl(this.returnUrl || '/home');
      return;
    }

    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],
    });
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
    if (this.subscription) {
      this.subscription.unsubscribe();
    }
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
    if (socialPlatform === 'facebook') {
      socialPlatformProvider = FacebookLoginProvider.PROVIDER_ID;
    } else if (socialPlatform === 'google') {
      socialPlatformProvider = GoogleLoginProvider.PROVIDER_ID;
    }
    this.socialAuthService
      .signIn(socialPlatformProvider)
      .then((userData: any) => {
        const socialModel: any = {
          token: userData.authToken,
          firstname: userData.name.split(' ')[0],
          lastname: userData.name.split(' ')[1],
          provider: userData.provider,
          name: userData.name,
          email: userData.email,
          password: this.generatePassword(),
          job: '',
          image: userData.photoUrl,
          idToken: userData.idToken,
        };
        this.customLogin(socialModel);
      });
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
