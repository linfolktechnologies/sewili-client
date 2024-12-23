import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { BackToHomeComponent } from '../../../components/back-to-home/back-to-home.component';
import { Router, RouterLink } from '@angular/router';
import {
  FacebookLoginProvider,
  GoogleLoginProvider,
  SocialAuthService,
} from 'angularx-social-login';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { LoginModel, SocialLoginModel } from '../../../models/login.model';
import { User } from '../../../models/user.model';
import { Subscription } from 'rxjs';
import { AuthLoginService } from '../../../services/auth/auth.login.service';
import { UserService } from '../../../services/user/user.service';
import { GlobalService } from '../../../services/common/global.service';
import { SHARED_IMPORTS } from '../../../shared/imports/shared-standalong-imports';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
  standalone: true,
  imports: [...SHARED_IMPORTS],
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
  private subscription!: Subscription;
  constructor(
    private authService: AuthLoginService,
    //private alertify: AlertifyService,
    private fb: FormBuilder,
    private router: Router,
    private socialAuthService: SocialAuthService,
    private userService: UserService,
    //private signalRService: SignalRService,
    //private recaptchaV3Service: ReCaptchaV3Service,
    private globalService: GlobalService
  ) {}

  ngOnInit() {
    if (this.authService.loggedIn()) {
      this.router.navigate(['/userhome']);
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

  login() {
    this.isSubmit = true;
    console.log(this.model);
    this.authService.login(this.loginForm.value).subscribe(
      () => {
        //this.alertify.success('login success!');
        this.globalService.triggerRefresh();
      },
      (error: any) => {
        this.isSubmit = false;
        //this.alertify.error(error.message);
      }
    );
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
    localStorage.removeItem('token');
    //this.alertify.message('logged out');
    //this.signalRService.stopHubConnection();
  }

  OnSubmit(loginForm: any) {
    this.isSubmit = true;
    this.authService.login(loginForm.value).subscribe(
      () => {
        //this.alertify.success('login success!');
      },
      (error: any) => {
        this.isSubmit = false;
        //this.alertify.error(error.message);
      },
      () => {
        this.router.navigate(['/userhome']);
      }
    );
  }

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
          this.router.navigate(['/userhome']);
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
    this.authService.tokenExpired(token);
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
