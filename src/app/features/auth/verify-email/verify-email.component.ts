import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

/**
 * Where an account waits until its address is proven.
 *
 * Reached three ways, which is why it asks the server who it is talking to
 * rather than trusting what sent it here:
 *
 *  - straight after registering, by either signup path
 *  - by the guard, when an unverified session tries to go anywhere else
 *  - by someone who closed the tab and logged in again days later
 *
 * The last one is the reason the address is fetched rather than passed: by then
 * the browser remembers nothing, and asking the person to retype the address
 * they just signed up with reads as the site having lost them.
 */
@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslatePipe],
  templateUrl: './verify-email.component.html'
})
export class VerifyEmailComponent implements OnInit {
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  /** The address the code went to. Shown so they know which inbox to open. */
  email = '';

  code = '';
  isSubmitting = false;
  isResending = false;

  /** Set when the address could not be determined - then they can type it. */
  needsEmail = false;

  /** True while the status call is in flight, so nothing renders half-decided. */
  isLoading = true;

  /**
   * Whether a session exists. Decides where they go afterwards: the form path
   * arrives here signed out, the Google path arrives signed in.
   */
  private isSignedIn = false;

  /** Where they were headed before signing up, carried through to sign-in. */
  private returnUrl: string | null = null;

  constructor() {
    // Read in the constructor, not ngOnInit: getCurrentNavigation returns null
    // once the navigation has finished, and by ngOnInit it has.
    const passed = this.router.getCurrentNavigation()?.extras?.state
      ?? (typeof history !== 'undefined' ? history.state : null);

    this.email = String(passed?.['email'] ?? '').trim();
    this.returnUrl = passed?.['returnUrl'] ?? null;
  }

  ngOnInit(): void {
    this.auth.emailVerificationStatus().subscribe({
      next: (response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? {};

        this.isLoading = false;

        // The endpoint is anonymous and answers a caller with no session with
        // a null address rather than a 401, so the address it returns is the
        // signal: it comes from the claims, and there are no claims without a
        // session. Reading a 200 as "signed in" would send the form path -
        // which registers without signing anybody in - to the home page
        // afterwards instead of to sign-in.
        const sessionEmail = String(content.email ?? '').trim();
        this.isSignedIn = sessionEmail.length > 0;

        // Already done - somebody who verified elsewhere and came back to a
        // stale tab should not be asked to do it twice.
        if (content.verified === true) {
          this.auth.markEmailVerified(true);
          this.router.navigate(['/']);
          return;
        }

        // The session's address wins over anything passed in: it is the one the
        // code was actually sent to.
        this.email = sessionEmail || this.email;
        this.needsEmail = !this.email;
      },

      // No session: the form signup path, which registers without signing in.
      // They can still verify, using the address registration passed through -
      // and if that is missing too, by typing it.
      error: () => {
        this.isLoading = false;
        this.isSignedIn = false;
        this.needsEmail = !this.email;
      }
    });
  }

  submit(): void {
    const code = (this.code ?? '').trim();

    if (!this.email || code.length === 0) {
      return;
    }

    this.isSubmitting = true;

    this.auth.verifyEmail(this.email, code).subscribe({
      next: () => {
        this.isSubmitting = false;

        // The guard reads this, and it is what stops the redirect that sent
        // them here from sending them straight back.
        this.auth.markEmailVerified(true);

        this.toastr.success('Your email is confirmed.');

        // Setting up an authenticator is the last step of signing up, so the
        // address being proved hands straight over to it rather than dropping
        // them on the home page with one step silently skipped.
        //
        // The form path has no session yet - registering does not sign anybody
        // in - so it goes through sign-in first and lands on the setup page
        // afterwards. Either way MFA setup is the last thing they see.
        if (this.isSignedIn) {
          // Unless they have already done it. The two steps can happen in
          // either order - somebody can reach the authenticator through the
          // reminder before confirming their address - and sending a person who
          // is finished back to a setup page that only says "you are already
          // protected" reads as the site having lost its place.
          this.router.navigateByUrl(
            this.auth.isMfaComplete()
              ? (this.returnUrl || '/home')
              : '/auth/mfa-setup' + (this.returnUrl
                  ? '?returnUrl=' + encodeURIComponent(this.returnUrl)
                  : ''));
          return;
        }

        this.router.navigate(['/auth/login'], {
          queryParams: {
            returnUrl: '/auth/mfa-setup'
              + (this.returnUrl ? '?returnUrl=' + encodeURIComponent(this.returnUrl) : '')
          }
        });
      },
      error: () => {
        this.isSubmitting = false;
        this.code = '';

        // No toast here. The endpoint answers 400 with the reason - expired,
        // too many attempts, or simply wrong - and the error interceptor
        // already puts that on screen. Showing it again from here was two
        // toasts for one mistake, and the copy in this file could not tell
        // those three cases apart anyway: it read `description`, which the
        // exception handler fills with a stack trace in development and leaves
        // null in production, so every failure read "that code is not right".
      }
    });
  }

  resend(): void {
    if (!this.email) {
      return;
    }

    this.isResending = true;

    this.auth.resendVerificationCode(this.email).subscribe({
      // The server answers the same way whether or not the address has an
      // account, so this reports what was asked rather than what happened.
      next: () => {
        this.isResending = false;
        this.toastr.info('If that address needs confirming, a new code is on its way.');
      },
      error: () => {
        this.isResending = false;
        this.toastr.error('Could not send a new code. Try again in a moment.');
      }
    });
  }
}
