import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../auth.service';

/**
 * The code prompt shown after a password, for an account with an authenticator.
 *
 * Not the setup page. Setup enrols a new secret; this proves the one already
 * enrolled, and confusing the two would hand anybody who reached this screen a
 * fresh QR code - which is to say, a way to replace the second factor with
 * their own.
 *
 * There is no session at this point. Sign-in authenticated the password and
 * deliberately withheld the cookies; what the browser holds is a five minute
 * ticket naming a half-finished sign-in, and that ticket grants nothing until
 * a code is proved against it.
 */
@Component({
  selector: 'app-mfa-challenge',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './mfa-challenge.component.html'
})
export class MfaChallengeComponent {
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  code = '';
  isSubmitting = false;

  /** Counted down by the server, so somebody knows before they are locked out. */
  attemptsLeft: number | null = null;

  submit(): void {
    const code = (this.code ?? '').trim();

    if (code.length === 0) {
      return;
    }

    this.isSubmitting = true;

    this.auth.mfaChallenge(code).subscribe({
      next: () => {
        this.isSubmitting = false;

        // The service handles the session and the redirect, exactly as it does
        // for a sign-in with no second factor - by this point the two are the
        // same thing.
        this.toastr.success('Signed in.');
      },

      error: (error: any) => {
        this.isSubmitting = false;
        this.code = '';

        const body = error?.error ?? {};
        const message = body.message ?? 'That code could not be checked.';

        this.attemptsLeft = typeof body.attemptsLeft === 'number' ? body.attemptsLeft : null;
        this.toastr.error(message);

        // The ticket is gone - expired, or spent on too many wrong codes - so
        // there is nothing left to answer and the honest next step is the
        // sign-in form.
        if (this.attemptsLeft === null) {
          this.router.navigate(['/auth/login']);
        }
      }
    });
  }
}
