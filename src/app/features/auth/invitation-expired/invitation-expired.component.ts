import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthLoginService } from '../auth.service';

/**
 * Where an out-of-date invitation link lands.
 *
 * An expired link used to drop the person on an ordinary signup form with no
 * explanation, which for somebody who already has an account could only end in
 * a refusal. They are told instead: who invited them, that the link has run
 * out, and what they can do about it.
 *
 * Nothing here joins anybody to anything. The expiry is the point - the
 * membership, and the right to set a password on the invited account, both
 * belong to a live token and neither is granted from this page.
 */
@Component({
  selector: 'app-invitation-expired',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './invitation-expired.component.html'
})
export class InvitationExpiredComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthLoginService);

  token = '';
  loading = true;

  agentName = 'an agency';
  knownName: string | null = null;
  email = '';

  /** 0 no account, 1 signed up but never set a password, 2 a working account. */
  accountState = 0;

  /**
   * Which of the two panels is showing. The password step comes first when
   * there is one to offer, because somebody who abandoned signup half way
   * through cannot act on any of the choices until they can sign in.
   */
  step: 'password' | 'notice' | 'choose' = 'notice';

  ngOnInit(): void {
    this.token = String(this.route.snapshot.queryParamMap.get('invite') || '').trim();

    // Coming back from the set-password page, which was handed this as its
    // returnUrl. The password is done; the explanation is what is left.
    const returned = this.route.snapshot.queryParamMap.get('passwordSet') === '1';

    if (!this.token) {
      this.loading = false;
      this.step = 'choose';
      return;
    }

    this.auth.previewInvitation(this.token).subscribe({
      next: (preview: any) => {
        this.loading = false;

        this.agentName = preview?.agentName || 'an agency';
        this.knownName = preview?.knownName || null;
        this.email = preview?.email || '';
        this.accountState = Number(preview?.accountState ?? 0);

        // A token that still works has no business here.
        if (preview?.isValid) {
          this.router.navigate(['/auth-signup'], { queryParams: { invite: this.token } });
          return;
        }

        this.step = !returned && this.canFinishPassword ? 'password' : 'notice';
      },
      error: () => {
        this.loading = false;
        this.step = 'notice';
      }
    });
  }

  /**
   * Whether the abandoned password step can be picked up again.
   *
   * Only from the browser that abandoned it: the token comes from that
   * session's own social signup, not from the invitation. Minting one from an
   * expired invitation instead would mean a link that has run out still grants
   * the right to set a password on a real account, which is the one thing the
   * expiry is there to stop.
   */
  get canFinishPassword(): boolean {
    return this.accountState === 1 && !!this.storedPasswordToken;
  }

  private get storedPasswordToken(): string {
    const pending: any = this.auth.getPendingSocialUserProfile();
    return String(pending?.setPasswordToken || '').trim();
  }

  /** Back to the page they closed, and back here once it is done. */
  finishPassword(): void {
    const token = this.storedPasswordToken;

    if (!token) {
      this.step = 'notice';
      return;
    }

    this.router.navigate(['/auth-social-set-password'], {
      queryParams: {
        token,
        returnUrl: `/auth/invitation-expired?invite=${encodeURIComponent(this.token)}&passwordSet=1`
      }
    });
  }

  next(): void {
    this.step = 'choose';
  }

  /**
   * The account exists but has no password and this browser has no token for
   * it. Password recovery is the way back in - it proves the address the same
   * way the invitation did, and it is the flow that already sends that email.
   */
  recoverByEmail(): void {
    this.router.navigate(['/auth-re-password'], {
      queryParams: this.email ? { email: this.email } : {}
    });
  }
}
