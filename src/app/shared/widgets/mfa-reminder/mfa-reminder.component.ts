import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthLoginService } from '../../../features/auth/auth.service';

/**
 * The standing reminder to finish setting up an authenticator.
 *
 * Sits under the navbar on the right, on every page, for any signed-in account
 * that has not completed setup. Mounted once beside the router outlet rather
 * than per page: it has to appear wherever somebody lands after signing in,
 * and a banner only present where somebody remembered to put it is a reminder
 * that reminds nobody.
 *
 * Dismissable for the session, not permanently. The point is that it comes
 * back tomorrow - "every time the user logs in" is the requirement - so
 * dismissing hides it until this tab is closed and no longer.
 *
 * It does not block anything. Making MFA compulsory at signup turns a
 * forgotten phone into an account nobody can finish creating; this is the
 * pressure instead of a wall.
 */
@Component({
  selector: 'app-mfa-reminder',
  standalone: true,
  imports: [CommonModule, RouterLink],
  // Not positioned here. The top-right stack in app.component.html holds this
  // and the unfinished-ad alert in one column, so the two never overlap.
  template: `
    <div *ngIf="visible"
         class="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/60
                shadow-lg rounded-md p-4"
         role="status">

      <div class="flex items-start gap-3">
        <i class="mdi mdi-shield-alert-outline text-amber-500 text-xl leading-none mt-0.5"></i>

        <div class="min-w-0">
          <p class="font-semibold text-sm mb-1">Finish securing your account</p>
          <p class="text-slate-400 text-xs mb-3">
            Set up two-factor authentication with an authenticator app. It takes about a minute.
          </p>

          <div class="flex items-center gap-3">
            <a [routerLink]="['/auth/mfa-setup']" [queryParams]="{ returnUrl: currentUrl }"
               class="btn btn-sm bg-blue-600 hover:bg-blue-700 border-blue-600 hover:border-blue-700 text-white rounded-md">
              Set up now
            </a>

            <button type="button" (click)="dismiss()"
                    class="text-slate-400 text-xs hover:text-blue-600">
              Later
            </button>
          </div>
        </div>

        <button type="button" (click)="dismiss()" aria-label="Dismiss"
                class="ms-auto text-slate-400 hover:text-slate-600 leading-none">
          <i class="mdi mdi-close"></i>
        </button>
      </div>
    </div>
  `
})
export class MfaReminderComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);

  visible = false;
  currentUrl = '/';

  private dismissed = false;
  private navigation?: Subscription;

  ngOnInit(): void {
    this.currentUrl = this.router.url;
    this.check();

    // Re-checked on navigation because signing in does not reload the page:
    // somebody who arrives anonymous, signs in, and lands on their profile
    // would otherwise not see this until their next full page load.
    this.navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.currentUrl = this.router.url;
        this.check();
      });
  }

  ngOnDestroy(): void {
    this.navigation?.unsubscribe();
  }

  dismiss(): void {
    // For this tab only. Not written to storage on purpose - the requirement
    // is that it returns on the next sign-in, and a remembered dismissal is
    // how a reminder quietly stops existing.
    this.dismissed = true;
    this.visible = false;
  }

  private check(): void {
    if (this.dismissed) {
      return;
    }

    // Never on the auth pages. The setup page itself is one of them, and a
    // banner telling somebody to go where they already are reads as broken.
    // Nor on the deactivated-account screen, whose whole point is to offer
    // three choices and nothing else.
    if (this.currentUrl.startsWith('/auth/') || this.currentUrl.startsWith('/auth-')
      || this.currentUrl.startsWith('/account/')) {
      this.visible = false;
      return;
    }

    if (!this.auth.loggedIn()) {
      this.visible = false;
      return;
    }

    // The remembered yes, before asking. Setup is one-way, so a true answer
    // cannot go stale, and this keeps a request off every navigation.
    if (this.auth.isMfaComplete()) {
      this.visible = false;
      return;
    }

    // Not asked while the server is known not to have two-factor sign-in (see
    // AuthLoginService.isEndpointMissing). Asking on every page only filled the
    // console with the same 404.
    if (this.auth.isEndpointMissing('mfaStatus')) {
      this.visible = false;
      return;
    }

    this.auth.mfaStatus().subscribe({
      next: (response) => {
        const content = response?.responseBody?.content ?? response?.ResponseBody?.Content ?? {};

        if (content.complete === true) {
          this.auth.markMfaComplete(true);
          this.visible = false;
          return;
        }

        // Only for somebody the server recognises. An empty email here means
        // the session is not what the browser thinks it is, and nagging a
        // visitor who is not signed in would be nonsense.
        this.visible = !!content.email && !this.dismissed;
      },

      // Silent. A reminder that turns a network blip into an error message is
      // worse than one that waits for the next page. A 404 is not a blip: the
      // endpoint is not there, and will not be on the next page either.
      error: (error: HttpErrorResponse) => {
        this.visible = false;

        if (error?.status === 404) {
          this.auth.markEndpointMissing('mfaStatus');
        }
      }
    });
  }
}
