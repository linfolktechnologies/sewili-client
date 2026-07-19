import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, HostListener, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import * as feather from 'feather-icons';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AddAgentToUserRequest, AuthLoginService } from '../../../features/auth/auth.service';
import { ToastrService } from 'ngx-toastr';
import { Router } from '@angular/router';
import { FacebookLoginProvider, GoogleSigninButtonModule, SocialAuthService, SocialUser } from '@abacritt/angularx-social-login';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-auth-signup',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    GoogleSigninButtonModule
  ],
  templateUrl: './auth-signup.component.html',
  styleUrl: './auth-signup.component.scss'
})

export class AuthSignupComponent implements
  OnInit, AfterViewInit {
  signupForm!: FormGroup;
  currentStep = 1;
  isSubmitting = false;
  isSocialSubmit = false;
  returnUrl = '';
  forceAgentOnboarding = false;
  private forceAgentUserCode = '';
  private hasCompletedForcedOnboarding = false;
  private handledSocialUserKey: string | null = null;
  private awaitingGoogleAuth = false;

  constructor(
    private fb: FormBuilder,
    private authService: AuthLoginService,
    private toastr: ToastrService,
    private route: ActivatedRoute,
    private router: Router,
    private socialAuthService: SocialAuthService
  ) {}

  ngOnInit(): void {
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();
    this.forceAgentUserCode = String(this.route.snapshot.queryParamMap.get('userCode') || '').trim();
    const forceAgentOnboardingParam = String(this.route.snapshot.queryParamMap.get('forceAgentOnboarding') || '').trim().toLowerCase();
    this.forceAgentOnboarding = forceAgentOnboardingParam === 'true' || forceAgentOnboardingParam === '1' || this.authService.isForceAgentOnboarding();

    this.signupForm = this.fb.group({
      userType: ['', Validators.required],
      agentAuthCode: [''],
      noAuthCode: [false],
      username: ['', Validators.required],
      password: ['', [Validators.required, Validators.minLength(8)]],
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      agentTitle: [''],
      agentName: [''],
      agentDomainName: [''],
      agentDescription: [''],
    });

    this.signupForm.get('userType')?.valueChanges.subscribe(() => {
      this.applyRoleRules();
      this.applyPrivateSellerDefaults();
      this.currentStep = 1;
    });

    this.signupForm.get('firstName')?.valueChanges.subscribe(() => {
      this.applyPrivateSellerDefaults();
    });

    this.signupForm.get('lastName')?.valueChanges.subscribe(() => {
      this.applyPrivateSellerDefaults();
    });

    this.signupForm.get('username')?.valueChanges.subscribe(() => {
      this.applyPrivateSellerDefaults();
    });

    this.signupForm.get('noAuthCode')?.valueChanges.subscribe((checked) => {
      if (checked) {
        this.signupForm.patchValue({ agentAuthCode: '' }, { emitEvent: false });
      }
    });

    this.applyRoleRules();

    if (this.forceAgentOnboarding) {
      this.enterForceAgentOnboardingMode();
    }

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

  ngAfterViewInit() {
    feather.replace();
  }

  get isAgent(): boolean {
    return this.signupForm?.get('userType')?.value === 'agent';
  }

  get totalSteps(): number {
    if (!this.isAgent) {
      return 2;
    }

    if (this.signupForm?.get('noAuthCode')?.value) {
      return 3;
    }

    return this.isAgent ? 4 : 2;
  }

  get isNoCodeAgentFlow(): boolean {
    return this.isAgent && !!this.signupForm?.get('noAuthCode')?.value;
  }

  get areUserFieldsComplete(): boolean {
    return this.areControlsValid(this.getRequiredUserControls());
  }

  get showUserFieldsStep(): boolean {
    return (!this.isAgent && this.currentStep === 2)
      || (this.isAgent && !this.isNoCodeAgentFlow && this.currentStep === 3);
  }

  get showAgentAuthCodeStep(): boolean {
    return this.isAgent && this.currentStep === 2;
  }

  get showAgentNoCodeStep(): boolean {
    return this.isAgent && this.isNoCodeAgentFlow && this.currentStep === 3;
  }

  get showAgentDetailsOnlyStep(): boolean {
    return this.isAgent && this.currentStep === 4;
  }

  get canSubmitFromUi(): boolean {
    return this.currentStep === this.totalSteps && this.isFinalStepValid(false) && !this.isSubmitting;
  }

  get canLeavePageViaUi(): boolean {
    return !this.forceAgentOnboarding;
  }

  nextStep(): void {
    if (!this.canMoveNext()) {
      return;
    }

    if (this.currentStep < this.totalSteps) {
      this.currentStep += 1;
    }
  }

  prevStep(): void {
    if (this.currentStep > 1) {
      this.currentStep -= 1;
    }
  }

  submit(): void {
    if (this.currentStep !== this.totalSteps) {
      return;
    }

    if (!this.isFinalStepValid(true)) {
      return;
    }

    const formValue = this.signupForm.value;

    if (this.forceAgentOnboarding) {
      const socialPayload = this.buildSocialOnboardingPayload(formValue);
      if (!socialPayload) {
        return;
      }

      this.isSubmitting = true;
      this.authService.addAgentToUser(socialPayload).subscribe({
        next: (response) => {
          this.hasCompletedForcedOnboarding = true;
          this.authService.finalizeAgentOnboardingSession(response, socialPayload.tenantId || null);
          this.authService.clearForceAgentOnboarding();
          this.authService.clearPendingSocialUserProfile();
          this.toastr.success('Account setup completed successfully.');
          this.authService.redirectLoggedInUser('/home');
        },
        error: () => {
          this.toastr.error('Unable to complete account setup. Please try again.');
          this.isSubmitting = false;
        },
        complete: () => {
          this.isSubmitting = false;
        },
      });
      return;
    }

    const payload: any = {
      username: (formValue.username || '').trim(),
      firstName: (formValue.firstName || '').trim(),
      lastName: (formValue.lastName || '').trim(),
      email: (formValue.email || '').trim(),
      tenantId: null,
      isStandalone: !this.isAgent,
      agent: this.isAgent
        ? {
            title: (formValue.agentTitle || '').trim(),
            name: (formValue.agentName || '').trim(),
            domainName: (formValue.agentDomainName || '').trim(),
            domainVerified: false,
            description: (formValue.agentDescription || '').trim(),
          }
        : null,
    };

    if (!this.forceAgentOnboarding) {
      payload.password = formValue.password;
    }

    this.isSubmitting = true;
    this.authService.register(payload).subscribe({
      next: () => {
        this.hasCompletedForcedOnboarding = true;
        this.authService.clearForceAgentOnboarding();
        this.authService.clearPendingSocialUserProfile();
        this.toastr.success('Registration completed successfully.');
        this.router.navigate(['/auth/login'], {
          queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : undefined
        });
      },
      error: () => {
        this.toastr.error('Unable to register. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      },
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

  private canMoveNext(): boolean {
    const userControls = this.getRequiredUserControls();

    if (this.forceAgentOnboarding) {
      if (this.currentStep === 3) {
        this.touchControls(userControls);
        return this.areControlsValid(userControls);
      }

      return this.currentStep < this.totalSteps;
    }

    if (this.currentStep === 1) {
      const control = this.signupForm.get('userType');
      control?.markAsTouched();
      return !!control?.valid;
    }

    if (!this.isAgent && this.currentStep === 2) {
      this.touchControls(userControls);
      return this.areControlsValid(userControls);
    }

    if (this.isAgent && this.currentStep === 2) {
      const authCode = (this.signupForm.get('agentAuthCode')?.value || '').trim();
      const noAuthCode = !!this.signupForm.get('noAuthCode')?.value;
      return authCode.length > 0 || noAuthCode;
    }

    if (this.isAgent && this.currentStep === 3) {
      this.touchControls(userControls);
      return this.areControlsValid(userControls);
    }

    return true;
  }

  private isFinalStepValid(markTouched: boolean): boolean {
    const userControls = this.getRequiredUserControls();
    const agentControls = ['agentTitle', 'agentName', 'agentDomainName', 'agentDescription'];

    if (!this.isAgent) {
      if (markTouched) {
        this.touchControls(userControls);
      }
      return this.areControlsValid(userControls);
    }

    if (this.isNoCodeAgentFlow) {
      if (markTouched) {
        this.touchControls([...userControls, ...agentControls]);
      }
      return this.areControlsValid([...userControls, ...agentControls]);
    }

    if (markTouched) {
      this.touchControls(agentControls);
    }
    return this.areControlsValid(agentControls);
  }

  private applyRoleRules(): void {
    const agentControls = ['agentTitle', 'agentName', 'agentDomainName', 'agentDescription'];

    agentControls.forEach((controlName) => {
      const control = this.signupForm.get(controlName);
      if (!control) {
        return;
      }

      if (this.isAgent) {
        control.setValidators([Validators.required]);
      } else {
        control.clearValidators();
      }
      control.updateValueAndValidity({ emitEvent: false });
    });

    if (!this.isAgent) {
      this.signupForm.patchValue(
        {
          agentAuthCode: '',
          noAuthCode: false,
          agentTitle: '',
          agentName: '',
          agentDomainName: '',
          agentDescription: '',
        },
        { emitEvent: false }
      );
    }
  }

  canDeactivate(): boolean {
    return !this.forceAgentOnboarding || this.hasCompletedForcedOnboarding;
  }

  @HostListener('window:beforeunload', ['$event'])
  handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.canDeactivate()) {
      return;
    }

    event.preventDefault();
    event.returnValue = '';
  }

  private enterForceAgentOnboardingMode(): void {
    this.authService.setForceAgentOnboarding(true);
    this.signupForm.patchValue(
      {
        userType: 'private',
        noAuthCode: false,
        agentAuthCode: ''
      },
      { emitEvent: false }
    );

    const passwordControl = this.signupForm.get('password');
    passwordControl?.setValue('', { emitEvent: false });
    passwordControl?.clearValidators();
    passwordControl?.disable({ emitEvent: false });
    passwordControl?.updateValueAndValidity({ emitEvent: false });

    const pendingProfile = this.authService.getPendingSocialUserProfile();
    const storedProfile = this.getStoredAuthUserProfile();
    this.forceAgentUserCode = String(
      this.forceAgentUserCode
      || pendingProfile?.userCode
      || storedProfile.userCode
      || this.getStoredAuthUserCode()
      || ''
    ).trim();
    const fallbackName = this.firstNonEmptyString(storedProfile.name, pendingProfile?.name);
    const [fallbackFirstName, ...fallbackLastNameParts] = fallbackName.split(' ').filter(Boolean);

    this.signupForm.patchValue(
      {
        username: this.firstNonEmptyString(storedProfile.username, pendingProfile?.username),
        email: this.firstNonEmptyString(storedProfile.email, pendingProfile?.email),
        firstName: this.firstNonEmptyString(storedProfile.firstName, pendingProfile?.firstName) || fallbackFirstName || '',
        lastName: this.firstNonEmptyString(storedProfile.lastName, pendingProfile?.lastName) || fallbackLastNameParts.join(' '),
      },
      { emitEvent: false }
    );

    this.applyRoleRules();
    this.applyPrivateSellerDefaults();
    this.currentStep = 1;
  }

  private buildSocialOnboardingPayload(formValue: any): AddAgentToUserRequest | null {
    const userCode = this.resolveForceAgentUserCode();
    if (!userCode) {
      this.toastr.error('Missing user code. Please start social signup again.');
      return null;
    }

    const fullName = this.buildPreferredDisplayName(formValue);
    const isAgent = this.isAgent;
    const authCode = String(formValue.agentAuthCode || '').trim();
    const noAuthCode = !!formValue.noAuthCode;

    if (!isAgent) {
      return {
        userCode,
        isStandalone: true,
        tenantId: null,
        agent: {
          title: fullName,
          name: fullName,
          domainName: '',
          domainVerified: false,
          description: 'private user',
        },
      };
    }

    if (!noAuthCode && authCode) {
      if (!this.isGuidLike(authCode)) {
        this.toastr.error('Agent auth code must be a valid identifier.');
        return null;
      }

      return {
        userCode,
        isStandalone: false,
        tenantId: authCode,
        agent: null,
      };
    }

    return {
      userCode,
      isStandalone: false,
      tenantId: null,
      agent: {
        title: String(formValue.agentTitle || '').trim(),
        name: String(formValue.agentName || '').trim(),
        domainName: String(formValue.agentDomainName || '').trim(),
        domainVerified: false,
        description: String(formValue.agentDescription || '').trim(),
      },
    };
  }

  private isGuidLike(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '').trim());
  }

  private getRequiredUserControls(): string[] {
    if (this.forceAgentOnboarding) {
      return ['username', 'firstName', 'lastName', 'email'];
    }

    return ['username', 'password', 'firstName', 'lastName', 'email'];
  }

  private applyPrivateSellerDefaults(): void {
    const userType = String(this.signupForm?.get('userType')?.value || '').trim().toLowerCase();
    if (userType !== 'private') {
      return;
    }

    const displayName = this.buildPreferredDisplayName(this.signupForm.getRawValue());
    this.signupForm.patchValue(
      {
        agentTitle: displayName,
        agentName: displayName,
        agentDescription: 'private user',
        agentDomainName: '',
        agentAuthCode: '',
        noAuthCode: false,
      },
      { emitEvent: false }
    );

    if (this.currentStep > 2) {
      this.currentStep = 2;
    }
  }

  private buildPreferredDisplayName(source: any): string {
    const firstName = String(source?.firstName || '').trim();
    const lastName = String(source?.lastName || '').trim();
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
    if (fullName) {
      return fullName;
    }

    return String(source?.username || '').trim();
  }

  private resolveForceAgentUserCode(): string {
    const resolved = String(
      this.forceAgentUserCode
      || this.authService.getPendingSocialUserProfile()?.userCode
      || this.route.snapshot.queryParamMap.get('userCode')
      || this.getStoredAuthUserCode()
      || ''
    ).trim();

    this.forceAgentUserCode = resolved;
    return resolved;
  }

  private getStoredAuthUserCode(): string {
    const parseUserCode = (raw: string | null): string => {
      if (!raw) {
        return '';
      }

      try {
        const parsed = JSON.parse(raw);
        return String(parsed?.userCode || parsed?.UserCode || '').trim();
      } catch {
        return '';
      }
    };

    const localValue = typeof localStorage !== 'undefined' ? parseUserCode(localStorage.getItem('authUser')) : '';
    if (localValue) {
      return localValue;
    }

    return typeof sessionStorage !== 'undefined'
      ? parseUserCode(sessionStorage.getItem('authUser'))
      : '';
  }

  private getStoredAuthUserProfile(): {
    userCode: string;
    username: string;
    email: string;
    firstName: string;
    lastName: string;
    name: string;
  } {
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

    const fromStorage = (key: string): string => {
      if (typeof localStorage !== 'undefined') {
        const value = String(localStorage.getItem(key) || '').trim();
        if (value) {
          return value;
        }
      }

      if (typeof sessionStorage !== 'undefined') {
        return String(sessionStorage.getItem(key) || '').trim();
      }

      return '';
    };

    const authUser = (typeof localStorage !== 'undefined'
      ? parseUser(localStorage.getItem('authUser'))
      : null)
      || (typeof sessionStorage !== 'undefined'
        ? parseUser(sessionStorage.getItem('authUser'))
        : null)
      || {};

    const firstName = this.firstNonEmptyString(
      fromStorage('firstName'),
      authUser['firstName'],
      authUser['given_name']
    );
    const lastName = this.firstNonEmptyString(
      fromStorage('lastName'),
      authUser['lastName'],
      authUser['family_name']
    );
    const name = this.firstNonEmptyString(
      fromStorage('fullName'),
      [firstName, lastName].filter(Boolean).join(' '),
      authUser['name']
    );

    return {
      userCode: this.firstNonEmptyString(authUser['userCode'], authUser['UserCode']),
      username: this.firstNonEmptyString(
        fromStorage('userName'),
        authUser['userName'],
        authUser['username']
      ),
      email: this.firstNonEmptyString(
        fromStorage('email'),
        authUser['email'],
        authUser['emailAddress']
      ),
      firstName,
      lastName,
      name,
    };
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

  private touchControls(controlNames: string[]): void {
    controlNames.forEach((controlName) => this.signupForm.get(controlName)?.markAsTouched());
  }

  private areControlsValid(controlNames: string[]): boolean {
    return controlNames.every((controlName) => !!this.signupForm.get(controlName)?.valid);
  }

}
