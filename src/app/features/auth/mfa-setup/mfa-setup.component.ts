import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth.service';

/**
 * Setting up an authenticator app - the last step of signing up.
 *
 * Two ways in: the end of registration, and the reminder in the navbar for
 * anybody who skipped it. Both land here, so the page has to work for somebody
 * halfway through joining and for somebody who has been using the site for
 * months.
 *
 * The QR is drawn by the server and arrives as a data URI. It is not fetched
 * from a public QR service, because the URL it encodes contains the shared
 * secret - handing that to a third party in a query string would put the whole
 * second factor in somebody else's logs.
 */
@Component({
  selector: 'app-mfa-setup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './mfa-setup.component.html'
})
export class MfaSetupComponent implements OnInit {
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toastr = inject(ToastrService);

  /** The QR, as a data URI. Empty until enrolment starts. */
  qrCodeDataUri = '';

  /** The same secret in text, for typing in when there is no camera. */
  secretKey = '';

  code = '';

  isLoading = true;
  isStarting = false;
  isSubmitting = false;

  /** Set when they arrive already set up, so the page says so rather than re-enrolling. */
  alreadyComplete = false;

  /** Where to go once it is done. */
  private returnUrl = '';

  ngOnInit(): void {
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();

    this.auth.mfaStatus().subscribe({
      next: (response) => {
        this.isLoading = false;

        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? {};

        if (content.complete === true) {
          this.alreadyComplete = true;
          this.auth.markMfaComplete(true);
          return;
        }

        // Nobody signed in. The reminder never sends an anonymous visitor
        // here, but a bookmark can, and sign-in is the honest next step.
        if (!content.email) {
          this.router.navigate(['/auth/login'], {
            queryParams: { returnUrl: '/auth/mfa-setup' }
          });
          return;
        }

        this.start();
      },

      error: () => {
        this.isLoading = false;
        this.toastr.error('Could not check your account. Try again in a moment.');
      }
    });
  }

  /**
   * Asks for a secret and a QR.
   *
   * Called on arrival rather than behind a button: the page exists to show a
   * QR, and making somebody press "begin" first is a step that asks nothing.
   */
  start(): void {
    this.isStarting = true;

    this.auth.startMfaSetup().subscribe({
      next: (response) => {
        this.isStarting = false;

        const body = response?.responseBody ?? response?.ResponseBody ?? {};

        if (body.isSuccessful === false) {
          this.toastr.error(body.description || 'Setup could not be started.');
          return;
        }

        const content = body.content ?? body.Content ?? {};
        this.qrCodeDataUri = content.qrCodeDataUri ?? '';
        this.secretKey = content.secretKey ?? '';
      },

      error: () => {
        this.isStarting = false;
        this.toastr.error('Setup could not be started. Try again in a moment.');
      }
    });
  }

  submit(): void {
    const code = (this.code ?? '').trim();

    if (code.length === 0) {
      return;
    }

    this.isSubmitting = true;

    this.auth.verifyMfaCode(code).subscribe({
      next: (response) => {
        this.isSubmitting = false;

        const body = response?.responseBody ?? response?.ResponseBody ?? {};

        if (body.isSuccessful === false) {
          this.code = '';
          this.toastr.error(body.description || 'That code is not right.');
          return;
        }

        // What stops the reminder appearing on the next page.
        this.auth.markMfaComplete(true);

        this.toastr.success('Two-factor authentication is on.');
        this.leave();
      },

      error: () => {
        this.isSubmitting = false;
        this.code = '';
        this.toastr.error('That code could not be checked. Try again in a moment.');
      }
    });
  }

  /**
   * Leaves it for later.
   *
   * Deliberately possible. Making it compulsory at signup would turn a
   * forgotten phone into an account nobody can finish creating, and the
   * reminder in the navbar is there precisely so this stays a nudge rather
   * than a wall.
   */
  skip(): void {
    this.leave();
  }

  /**
   * Where setting up - or skipping - sends them.
   *
   * Home by name rather than '/', which is a redirect: navigating to a
   * redirect route that then bounces off a guard leaves the URL unchanged, and
   * from the outside that looks exactly like the button having done nothing.
   *
   * A returnUrl pointing back into the auth area is ignored. This page is
   * reached through sign-in with returnUrl=/auth/mfa-setup, so honouring it
   * literally would send somebody who has just finished straight back to the
   * page they finished on.
   *
   * replaceUrl, so the back button does not return to a setup form that has
   * already been completed and would now refuse to start again.
   */
  private leave(): void {
    const target = this.returnUrl && !this.returnUrl.startsWith('/auth')
      ? this.returnUrl
      : '/home';

    this.router.navigateByUrl(target, { replaceUrl: true });
  }

  /** Copies the typed key, for people setting the app up on the same device. */
  copySecret(): void {
    if (!this.secretKey) {
      return;
    }

    navigator.clipboard?.writeText(this.secretKey).then(
      () => this.toastr.info('Key copied.'),
      () => this.toastr.error('Could not copy. Select it and copy by hand.')
    );
  }
}
