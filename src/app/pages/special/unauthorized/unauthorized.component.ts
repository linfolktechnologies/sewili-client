import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

/**
 * 401 / Access denied.
 *
 * Two quite different people arrive here and the page has to tell them apart:
 * somebody whose session lapsed, who needs to sign in, and somebody signed in
 * whose account simply does not cover this screen. Offering "Sign in" to the
 * second is a loop - they sign in, come back, and are refused again.
 */
@Component({
  selector: 'app-unauthorized',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './unauthorized.component.html',
  styleUrl: './unauthorized.component.scss'
})
export class UnauthorizedComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly route = inject(ActivatedRoute);

  /** Where to send them after signing in, when a caller passed it on. */
  readonly returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();

  readonly isSignedIn = this.readSignedIn();

  private readSignedIn(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }

    return localStorage.getItem('isLoggedIn') === 'true'
      || sessionStorage.getItem('isLoggedIn') === 'true';
  }
}
