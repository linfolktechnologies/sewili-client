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
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { AgentAccessService } from '../../../features/user-profile/agent-dashboard/agent-access.service';

@Component({
  selector: 'app-auth-signup',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    GoogleSigninButtonModule, TranslatePipe],
  templateUrl: './auth-signup.component.html',
  styleUrl: './auth-signup.component.scss'
})

export class AuthSignupComponent implements
  OnInit, AfterViewInit {
  signupForm!: FormGroup;
  currentStep = 1;
  isSubmitting = false;
  isSocialSubmit = false;
  /** Footer year on the brand panel. */
  date: number = new Date().getFullYear();

  returnUrl = '';
  forceAgentOnboarding = false;
  private forceAgentUserCode = '';
  private hasCompletedForcedOnboarding = false;
  private handledSocialUserKey: string | null = null;
  private awaitingGoogleAuth = false;

  /**
   * The invitation this signup came from, if any.
   *
   * An invited person is joining a company that already exists, so every
   * question about founding one is wrong for them: the account type is decided,
   * the auth code is the link they clicked, and there is no agency to describe.
   */
  invitationToken = '';
  invitation: {
    isValid: boolean;
    email: string;
    agentName: string;
    tenantId: string;

    /**
     * 0 no account, 1 registered but never set a password, 2 a working account.
     * Decided server side, because it depends on the state of the account and
     * not on anything this page can see.
     */
    accountState?: number;

    /** True when there is an account on the invited address, whatever state. */
    hasAccount?: boolean;

    /** The account already works for some other real agency. */
    belongsToOtherAgency?: boolean;
    otherAgentName?: string;

    knownName?: string;
    reason?: string;
  } | null = null;
  isCheckingInvitation = false;

  /** Set while an existing account is being joined and redirected. */
  isJoining = false;
  joinMessage = '';

  /**
   * The invitation cannot be accepted, and saying why is the whole of what is
   * left to do here.
   *
   * Its own state rather than a toast: somebody already employed by another
   * agency needs to read the reason and act on it, and a message that fades
   * after five seconds over a signup form they cannot use is not that.
   */
  isBlocked = false;
  blockedMessage = '';

  constructor(
    private fb: FormBuilder,
    private authService: AuthLoginService,
    private toastr: ToastrService,
    private route: ActivatedRoute,
    private router: Router,
    private socialAuthService: SocialAuthService,
    private agentAccess: AgentAccessService
  ) {}

  ngOnInit(): void {
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();
    this.forceAgentUserCode = String(this.route.snapshot.queryParamMap.get('userCode') || '').trim();
    this.invitationToken = String(this.route.snapshot.queryParamMap.get('invite') || '').trim();

    const forceAgentOnboardingParam = String(this.route.snapshot.queryParamMap.get('forceAgentOnboarding') || '').trim().toLowerCase();
    const forceOnboardingRequested =
      forceAgentOnboardingParam === 'true' || forceAgentOnboardingParam === '1';

    // An invitation decides everything about this signup, so it overrides any
    // onboarding state left in the browser - and clears it.
    //
    // Onboarding mode fills the form from the signed-in account. Its flag lives
    // in session storage, is tied to no particular account, and outlives the
    // flow that set it. An invited person opening the link in an
    // administrator's browser therefore landed in that mode and was handed the
    // administrator's username and email, which the browser then completed with
    // the administrator's saved password.
    if (this.invitationToken) {
      // Onboarding mode is dropped straight away: its flag is tied to no
      // account at all, so there is never a case where an invitation should
      // inherit it.
      this.authService.clearForceAgentOnboarding();
      this.forceAgentOnboarding = false;

      // Whose session is open, however, is not decided here any more.
      //
      // This used to log everybody out and discard the stored social profile
      // the moment an invite token appeared, on the reasoning that an
      // invitation only ever goes to somebody with no account - so anyone
      // signed in had to be a different person. That is not true. Somebody
      // signs in with Google and then opens their own invitation from their
      // inbox, and clearing first threw away the name and address they had
      // just proved, leaving them retyping it into an empty form.
      //
      // The invitation's own email is what settles it, and that is not known
      // until the preview comes back. Nothing is prefilled before then, so no
      // foreign value is ever on screen while the question is open.
      // See resolveSessionAgainstInvitation.
    } else {
      this.forceAgentOnboarding =
        forceOnboardingRequested || this.authService.isForceAgentOnboarding();
    }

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

    // Done after the form exists, because it patches into it.
    this.applyInvitation();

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

  /**
   * Loads the invitation and locks the form to it.
   *
   * The email is fixed because the invitation is bound to it server side;
   * letting it be edited would only produce a signup the API then refuses.
   */
  private applyInvitation(): void {
    if (!this.invitationToken) {
      return;
    }

    this.isCheckingInvitation = true;

    this.authService.previewInvitation(this.invitationToken).subscribe({
      next: (preview) => {
        this.isCheckingInvitation = false;
        this.invitation = preview;

        if (!preview?.isValid) {
          // An expired link is a real invitation that ran out, and the person
          // holding it needs telling who invited them and what to do now.
          // Dropping them on a blank signup form was silent about all of it -
          // and for an address that already has an account, that form could
          // only ever be refused.
          if (preview?.isExpired) {
            this.router.navigate(['/auth/invitation-expired'], {
              queryParams: { invite: this.invitationToken }
            });
            return;
          }

          // An unrecognised token proves nothing about who is holding it, so
          // there is no address to check a session against. Treated as the
          // stranger case: the form falls back to an ordinary signup, and
          // anyone signed in here is turned out of it first.
          this.endForeignSession();
          this.invitationToken = '';
          return;
        }

        // Now the invited address is known, so whether the person at the
        // keyboard is that person can be answered.
        const theirOwnInvitation = this.resolveSessionAgainstInvitation(preview.email);

        // Already on another agency's books. Nothing this page offers can
        // settle that - not a form, and not a join the API is going to refuse
        // a moment later - so it says so and stops.
        if (preview.belongsToOtherAgency === true) {
          this.blockInvitation(preview.reason);
          return;
        }

        // An address that already has an account is never sent to the signup
        // form - it could only be refused there. Somebody who registered
        // through Google and closed the set-password page is one case; the
        // other, and the common one, is somebody who was invited, went and
        // signed up on their own, and then came back to the link.
        if (this.hasAccountAlready(preview)) {
          this.joinExistingAccount(preview, theirOwnInvitation);
          return;
        }

        this.showInvitedSignupForm(preview, theirOwnInvitation);
      },
      error: () => {
        this.isCheckingInvitation = false;

        // The preview never answered, so the invited address is unknown and no
        // session in this browser can be matched against it. Unknown has to
        // mean stranger here, or a failed request would be a way to keep a
        // foreign session alive on an invitation page.
        this.endForeignSession();
        this.invitationToken = '';
      }
    });
  }

  /**
   * Joins an account that already exists, then sends them where they can
   * actually finish.
   *
   * Three ends, and the server picks: set a password, sign in, or - if the
   * account vanished between the preview and now - fall back to the form.
   */
  private joinExistingAccount(preview: any, theirOwnInvitation: boolean): void {
    this.isJoining = true;
    this.joinMessage = '';

    this.authService.acceptInvitation(this.invitationToken).subscribe({
      next: (result) => {
        this.isJoining = false;
        this.joinMessage = result?.message || '';

        if (result?.nextStep === 'SetPassword' && result?.setPasswordToken) {
          this.toastr.success(result.message || `You have joined ${preview.agentName}.`);
          this.router.navigate(['/auth-social-set-password'], {
            queryParams: { token: result.setPasswordToken }
          });
          return;
        }

        if (result?.nextStep === 'SignIn') {
          this.toastr.success(result.message || `You have joined ${preview.agentName}.`);
          this.goToSignInAfterJoin(result?.canApproveAdverts === true);
          return;
        }

        if (result?.nextStep === 'Register') {
          // No account after all - the preview and the accept disagreed, which
          // an account deleted between the two would do. The form is the path,
          // so it is opened properly rather than left as the empty first step
          // of a flow that has already been decided.
          this.showInvitedSignupForm(preview, theirOwnInvitation);
          return;
        }

        // A refusal. The API answers these with an ordinary response carrying
        // the reason, not an HTTP error, so this is where "already works for
        // somebody else" lands.
        this.blockInvitation(result?.message);
      },
      error: (error) => {
        this.isJoining = false;

        // The API's own words - it knows whether the token was spent, expired,
        // or the account already belongs to another agency. Either way the
        // account exists, so the signup form is not the answer: the reason
        // stays on screen with the sign-in door next to it.
        this.blockInvitation(error?.message);
      }
    });
  }

  /**
   * Whether the invited address already has an account.
   *
   * Three signals, any of which settles it, because the page must never open a
   * registration form for an address that has one - the API can only refuse
   * that, and the person is left retyping details into a form that will never
   * be accepted. hasAccount is the plain answer; accountState is the older
   * field and still authoritative where it is present; a known name means the
   * server greeted somebody, which it cannot do without an account.
   */
  private hasAccountAlready(preview: any): boolean {
    if (preview?.hasAccount === true) {
      return true;
    }

    const state = Number(preview?.accountState ?? 0);

    if (state === 1 || state === 2) {
      return true;
    }

    return String(preview?.knownName || '').trim().length > 0;
  }

  /**
   * Opens the form, for the one case it is for: an invited address with no
   * account behind it.
   *
   * Everything the invitation already settled is patched in and locked.
   */
  private showInvitedSignupForm(preview: any, theirOwnInvitation: boolean): void {
    this.isBlocked = false;
    this.isJoining = false;

    this.signupForm.patchValue({
      userType: 'agent',
      email: preview.email,
      agentAuthCode: '',
      noAuthCode: false
    });

    // What they already proved to Google, carried over rather than asked
    // for again - but only once the address on that account has been
    // matched to the address on the invitation. Without that check this is
    // the line that hands an invited employee the details of whoever was
    // last signed in on the machine.
    if (theirOwnInvitation) {
      this.prefillFromOwnSocialProfile();
    }

    this.signupForm.get('email')?.disable();

    // Locked as well as hidden. The invitation decided this, and the server
    // takes the agency from the token regardless - so a control that could
    // still be changed would only be a way to disagree with the outcome.
    this.signupForm.get('userType')?.disable();

    // Straight to their own details: everything before it was about
    // deciding which agency to join, and the link already decided.
    this.currentStep = this.invitedStep;
  }

  /**
   * Ends the page on an explanation.
   *
   * The invitation was real and the account exists, but the join cannot happen
   * - almost always because they already work for another agency. The form is
   * taken away rather than left there to be filled in and refused.
   */
  private blockInvitation(reason?: string | null): void {
    this.isJoining = false;
    this.isBlocked = true;
    this.blockedMessage = String(reason || '').trim()
      || 'This user is a part of another agency already, contact the invitee to settle.';
  }

  /**
   * Sends them to sign in, and says where to land once they have.
   *
   * Always through sign-in, never straight to a page.
   *
   * This used to branch on loggedIn(), which reads a flag out of local
   * storage - a client-side guess, not a session. When that guess was wrong it
   * navigated an anonymous visitor onto /user-profile, and since those routes
   * had no guard the page rendered and greeted them as a member. The account is
   * the server's to confirm, so the sign-in page confirms it; somebody
   * genuinely signed in is carried through by its own guard, which honours
   * returnUrl.
   *
   * Where they land is decided by what the invitation granted. An approver has
   * a console waiting on their profile and is shown it; everybody else has just
   * joined an agency and wants the site, not a settings page.
   */
  private goToSignInAfterJoin(canApproveAdverts: boolean): void {
    const landing = canApproveAdverts ? '/user-profile' : '/home';

    // Refreshed first so a browser that did have a live session is not left
    // reporting the access it had before the join. Its failure changes nothing
    // here: the sign-in page asks the server again either way.
    this.agentAccess.refresh().subscribe({
      next: () => this.navigateToSignIn(landing),
      error: () => this.navigateToSignIn(landing)
    });
  }

  private navigateToSignIn(returnUrl: string): void {
    this.router.navigate(['/auth/login'], { queryParams: { returnUrl } });
  }

  /**
   * The address is settled and shown read only: it came from an invitation or
   * from the provider they signed in with, and either way asking again could
   * only produce one that disagrees with the account.
   */
  get isEmailLocked(): boolean {
    return this.signupForm?.get('email')?.disabled === true;
  }

  /** True while signing up through an invitation link that still works. */
  get isInvited(): boolean {
    return !!this.invitationToken && this.invitation?.isValid === true && !this.isBlocked;
  }

  /** The one step an invited person sees: their own details. */
  get invitedStep(): number {
    return 1;
  }

  /**
   * Chose to be an agency and is founding one, rather than joining by
   * invitation. The only case that goes through the paywall.
   */
  get wantsAgency(): boolean {
    return this.isFoundingAgency;
  }

  /** Signing up as an agency of their own, rather than joining one. */
  get isFoundingAgency(): boolean {
    return this.isAgent && !this.isInvited && !this.forceAgentOnboarding;
  }

  get isAgent(): boolean {
    return this.signupForm?.get('userType')?.value === 'agent';
  }

  get totalSteps(): number {
    // Nothing to choose and no agency to describe, so there is one thing left
    // to do and no reason to draw a progress bar across it.
    if (this.isInvited) {
      return 1;
    }

    // Two either way now. The agency's details are asked for after it has been
    // paid for, so an agent signing up fills in exactly what a private seller
    // does - who they are - and describes the agency once it is real.
    return 2;
  }

  get isNoCodeAgentFlow(): boolean {
    return this.isAgent && !!this.signupForm?.get('noAuthCode')?.value;
  }

  get areUserFieldsComplete(): boolean {
    return this.areControlsValid(this.getRequiredUserControls());
  }

  get showUserFieldsStep(): boolean {
    return this.isInvited || this.currentStep === 2;
  }

  /**
   * Whether to ask for the agency alongside their own details.
   *
   * Signing up as an agency creates one now, unpaid. The paywall moved off
   * this form and onto the console door: an agency can exist, be branded and
   * be described without a plan, and it is administering it that has to be
   * paid for. So the name is asked for here, where somebody has just said
   * that is what they are.
   */
  get showAgencyFields(): boolean {
    return this.isAgent && !this.isInvited && !this.forceAgentOnboarding && this.currentStep === 2;
  }

  // The old multi-step agency flow, built around agency auth codes, is not
  // part of signing up any more - what it collected is now a short block on
  // the details step instead.
  get showAgentAuthCodeStep(): boolean {
    return false;
  }

  get showAgentNoCodeStep(): boolean {
    return false;
  }

  get showAgentDetailsOnlyStep(): boolean {
    return false;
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

    // getRawValue, not value: the email is disabled in the invited and social
    // flows because it is already known, and value drops disabled controls -
    // which would submit the one field we are most sure about as empty.
    const formValue = this.signupForm.getRawValue();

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
          this.toastr.success('Check your email for a confirmation code.');

          // A Google signup gets a code too. Google proved the address to
          // Google, which is not the same as proving it to us, and one flow is
          // one flow to keep working rather than two.
          //
          // Signed in already, unlike the form path, so nothing needs passing:
          // the verification page asks the server which address it sent to.
          this.router.navigate(['/auth/verify-email']);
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
      email: (formValue.email || this.signupForm.getRawValue().email || '').trim(),
      tenantId: this.isInvited ? this.invitation!.tenantId : null,
      invitationToken: this.isInvited ? this.invitationToken : null,

      // Three cases. An invited person joins a company that exists, so no agent
      // block and not standalone - the server takes the agency from the token
      // whatever is sent here. Somebody founding an agency sends its details
      // and gets one created, unpaid: the paywall is on the console door now,
      // not on the form. Everybody else is a private seller with the one-person
      // agency registration gives them.
      isStandalone: this.isInvited ? false : !this.isFoundingAgency,
      agent: this.isFoundingAgency
        ? {
            name: (formValue.agentName || '').trim(),
            title: (formValue.agentTitle || '').trim() || (formValue.agentName || '').trim(),
            domainName: (formValue.agentDomainName || '').trim(),
            description: (formValue.agentDescription || '').trim()
          }
        : null,
    };

    if (!this.forceAgentOnboarding) {
      payload.password = formValue.password;
    }

    // Captured now: the success handler clears the invitation state, and by
    // the time it decides where to send them the flag would already be false.
    const wasInvited = this.isInvited;

    this.isSubmitting = true;
    this.authService.register(payload).subscribe({
      next: () => {
        this.hasCompletedForcedOnboarding = true;
        this.authService.clearForceAgentOnboarding();
        this.authService.clearPendingSocialUserProfile();
        this.toastr.success('Check your email for a confirmation code.');

        // The code comes first now. Registering no longer finishes anything -
        // the account exists but has proven nothing, so it goes to the code
        // entry page rather than to sign-in.
        //
        // Where they were headed is carried through rather than acted on: the
        // verification page passes it to sign-in once the address is proven.
        //
        // Somebody who joined through an invitation lands on their profile once
        // signed in: that is where their new employer's branding appears, and
        // where the agency console shows up if they were given approval rights.
        const next = this.returnUrl || (wasInvited ? '/user-profile' : '');

        // In navigation state, not the query string. The address ends up in
        // browser history, in the referrer of anything the page loads, and in
        // any log that records URLs - and it is only a convenience here, since
        // the page asks for it when it has no session and none was passed.
        this.router.navigate(['/auth/verify-email'], {
          state: {
            email: payload.email,
            returnUrl: next || null
          }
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

    // An invited person is an agent, but joins an agency rather than founding
    // one - so their own details are the whole form. Without this they fell
    // through to the branch that validates the agency fields, which they never
    // see and which are therefore always empty: the button stayed disabled no
    // matter what they typed.
    if (this.isInvited) {
      if (markTouched) {
        this.touchControls(userControls);
      }
      return this.areControlsValid(userControls);
    }

    if (!this.isAgent) {
      if (markTouched) {
        this.touchControls(userControls);
      }
      return this.areControlsValid(userControls);
    }

    // An agent names their agency as well as themselves. Only the name: the
    // rest of agentControls is optional, and validating fields nobody has to
    // fill would hold the button down on empty inputs.
    const required = [...userControls, 'agentName'];

    if (markTouched) {
      this.touchControls(required);
    }

    return this.areControlsValid(required);
  }

  private applyRoleRules(): void {
    const agentControls = ['agentTitle', 'agentName', 'agentDomainName', 'agentDescription'];

    agentControls.forEach((controlName) => {
      const control = this.signupForm.get(controlName);
      if (!control) {
        return;
      }

      // The agency needs a name and nothing else. Title, domain and
      // description are all editable in console settings afterwards, and
      // demanding them at signup only lengthens the form somebody is trying
      // to get through.
      if (controlName === 'agentName' && this.isAgent && !this.isInvited && !this.forceAgentOnboarding) {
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
    // This mode exists to finish setting up the account that just signed up
    // through a social provider, and it fills the form from that account. It
    // must therefore never run for anybody else.
    //
    // A stale flag with no account behind it is cleared rather than honoured:
    // the alternative is a signup form pre-filled with whoever last used this
    // browser.
    if (!this.canOnboardCurrentAccount()) {
      this.authService.clearForceAgentOnboarding();
      this.authService.clearPendingSocialUserProfile();
      this.forceAgentOnboarding = false;
      return;
    }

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

    // The social profile first. It belongs to the person who just signed up
    // through the provider; the stored session belongs to whoever is signed in,
    // which is the same account here and the wrong one everywhere else.
    this.signupForm.patchValue(
      {
        username: this.firstNonEmptyString(pendingProfile?.username, storedProfile.username),
        email: this.firstNonEmptyString(pendingProfile?.email, storedProfile.email),
        firstName: this.firstNonEmptyString(pendingProfile?.firstName, storedProfile.firstName) || fallbackFirstName || '',
        lastName: this.firstNonEmptyString(pendingProfile?.lastName, storedProfile.lastName) || fallbackLastNameParts.join(' '),
      },
      { emitEvent: false }
    );

    // Their provider proved this address, so it is not up for editing. Asking
    // again invites a different one, which would then disagree with the account
    // they are already signed in to.
    const emailControl = this.signupForm.get('email');

    if (String(emailControl?.value || '').trim()) {
      emailControl?.disable({ emitEvent: false });
    }

    this.applyRoleRules();
    this.applyPrivateSellerDefaults();
    this.currentStep = 1;
  }

  /**
   * Whether onboarding may fill this form from the signed-in account.
   *
   * Only when the flow names a user code and it matches the account actually
   * signed in. That pairing is what ties the mode to one person; without it
   * the flag alone is enough to hand the current session's identity to
   * whoever opens the page next.
   */
  /**
   * Decides whether the person at the keyboard is the person invited.
   *
   * The invited address against the address of whatever account this browser
   * is holding - a live session, or a social signup that was never finished.
   * A match means they signed in with Google and then opened their own
   * invitation, which is ordinary and should not cost them their details.
   *
   * Anything else is treated as a stranger's browser and the session is ended.
   * That is the case this whole guard exists for: an invitation opened on the
   * administrator's machine, where every stored value on the page belongs to
   * the administrator and the browser will happily complete the password to
   * match.
   *
   * Returns true only when it is their own invitation.
   */
  private resolveSessionAgainstInvitation(invitedEmail: string | null | undefined): boolean {
    const invited = String(invitedEmail || '').trim().toLowerCase();

    const pending = this.authService.getPendingSocialUserProfile();
    const stored = this.getStoredAuthUserProfile();

    const held = [pending?.email, stored.email]
      .map((value) => String(value || '').trim().toLowerCase())
      .filter((value) => value.length > 0);

    // Nothing signed in and nothing half-finished: no session to end, and
    // nothing to carry over either.
    if (held.length === 0) {
      return false;
    }

    if (invited.length > 0 && held.includes(invited)) {
      return true;
    }

    this.endForeignSession();
    return false;
  }

  /**
   * Turns out whoever is signed in, and forgets what the browser remembers
   * about them.
   *
   * Called when the account in this browser is not the one invited. Leaving it
   * running means the invited person fills in the form inside somebody else's
   * session, which is how an administrator's username reached an employee's
   * signup page and the browser then filled in the matching password.
   */
  private endForeignSession(): void {
    this.authService.clearPendingSocialUserProfile();

    if (this.authService.loggedIn()) {
      this.authService.clearClientAuthState();
      this.authService.logout().subscribe({ next: () => {}, error: () => {} });
    }
  }

  /**
   * Carries over what they already gave their provider.
   *
   * Only ever called after the account has been matched to the invitation. The
   * email is patched by the invitation itself and locked, so it is not touched
   * here; the rest is a starting point they can still edit.
   */
  private prefillFromOwnSocialProfile(): void {
    const pending = this.authService.getPendingSocialUserProfile();
    const stored = this.getStoredAuthUserProfile();

    const firstName = this.firstNonEmptyString(pending?.firstName, stored.firstName);
    const lastName = this.firstNonEmptyString(pending?.lastName, stored.lastName);
    const username = this.firstNonEmptyString(pending?.username, stored.username);

    // Their provider gives one name in some locales, so a blank surname is not
    // a reason to leave the first name out too.
    const fallback = String(stored.name || '').trim().split(/\s+/).filter(Boolean);

    this.signupForm.patchValue(
      {
        firstName: firstName || fallback[0] || '',
        lastName: lastName || fallback.slice(1).join(' '),
        username: username || ''
      },
      { emitEvent: false }
    );
  }

  private canOnboardCurrentAccount(): boolean {
    // An invitation decides everything, and the invited person is somebody
    // else. Never inherit an identity into that.
    if (this.invitationToken) {
      return false;
    }

    // The flow has to name an account. A bare flag with nothing tying it to
    // anybody is what let this mode pre-fill a signup form with whoever last
    // used the browser, so that on its own is not enough.
    const pending = this.authService.getPendingSocialUserProfile();
    const wanted = String(this.forceAgentUserCode || pending?.userCode || '').trim();

    if (!wanted && !pending?.email) {
      return false;
    }

    // And if we can see which account is signed in, it has to be that one.
    // Early in this flow there may be nothing to compare against yet - the
    // password has only just been set - and requiring one made the legitimate
    // case fail, so an absent code is not treated as a mismatch.
    const stored = this.getStoredAuthUserProfile();
    const signedInCode = String(stored.userCode || this.getStoredAuthUserCode() || '').trim();

    if (signedInCode && wanted && !signedInCode.toLowerCase().includes(wanted.toLowerCase())
        && !wanted.toLowerCase().includes(signedInCode.toLowerCase())) {
      return false;
    }

    return true;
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
    return controlNames.every((controlName) => {
      const control = this.signupForm.get(controlName);

      if (!control) {
        return false;
      }

      // A disabled control reports valid === false, which is Angular saying
      // "not validated" rather than "wrong". The email on an invited signup is
      // disabled precisely because it is fixed and correct, so treating that as
      // a failure blocks the form on the one field nobody can fix.
      return control.disabled || control.valid;
    });
  }

}
