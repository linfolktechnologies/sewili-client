import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthLoginService } from '../../../features/auth/auth.service';
import { AdvertDraftService } from '../../services/advert-draft.service';

/** Where the alert has nothing to add, or would be in the way. */
// '/account/' is the deactivated-account screen: a held account cannot post
// the ad it is being reminded about, so the nudge would only be noise there.
const QUIET_ROUTES = ['/property/add', '/advert/add', '/auth/', '/auth-', '/payments/photo-slots', '/account/'];

const DISMISSED_KEY = 'sewili.unfinishedAdAlert.dismissed';

/**
 * "You have an unfinished ad", top right, under the MFA reminder.
 *
 * Drafts live on this device only, so nothing else on the site knows they
 * exist. Without this, an ad abandoned halfway - or one whose submit was cut
 * off - is only found again by opening the wizard.
 *
 * Dismissing hides it for this browser session and no longer: the draft is
 * still there tomorrow, and so is the reason to mention it.
 */
@Component({
  selector: 'app-unfinished-ad-alert',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div *ngIf="visible()"
         class="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/60
                shadow-lg rounded-md p-4"
         role="status">

      <div class="flex items-start gap-3">
        <i class="mdi mdi-file-document-edit-outline text-blue-600 text-xl leading-none mt-0.5"></i>

        <div class="min-w-0">
          <p class="font-semibold text-sm mb-1">
            {{ count() > 1 ? 'You have ' + count() + ' unfinished ads' : 'You have an unfinished ad' }}
          </p>
          <p class="text-slate-400 text-xs mb-3">{{ description() }}</p>

          <div class="flex items-center gap-3 flex-wrap">
            <button type="button" (click)="continueLatest()"
                    class="btn btn-sm bg-blue-600 hover:bg-blue-700 border-blue-600 hover:border-blue-700 text-white rounded-md">
              Continue
            </button>

            <a routerLink="/user-profile/drafts" class="text-slate-500 text-xs hover:text-blue-600">
              See all
            </a>

            <button type="button" (click)="dismiss()"
                    class="text-slate-400 text-xs hover:text-blue-600">
              Dismiss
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
export class UnfinishedAdAlertComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthLoginService);
  private readonly router = inject(Router);
  private readonly drafts = inject(AdvertDraftService);

  private readonly url = signal('/');
  private readonly signedIn = signal(false);
  private readonly dismissed = signal(UnfinishedAdAlertComponent.readDismissed());
  private navigation?: Subscription;

  readonly count = computed(() => this.drafts.unfinished().length);

  /** Continue opens the draft saved most recently. */
  readonly latest = computed(() => this.drafts.unfinished()[0] ?? null);

  readonly visible = computed(() =>
    !this.dismissed()
    && this.signedIn()
    && !!this.latest()
    && !QUIET_ROUTES.some((route) => this.url().startsWith(route)));

  readonly description = computed(() => {
    const latest = this.latest();

    if (!latest) {
      return '';
    }

    const title = latest.title ? `"${latest.title}"` : 'An untitled ad';

    return latest.interrupted
      ? `${title} didn't finish posting. It's saved on this device, ready to try again.`
      : `${title} is saved on this device. Pick up where you left off.`;
  });

  ngOnInit(): void {
    this.onNavigated();

    // Re-read on every navigation. Signing in does not reload the page, and
    // the drafts belong to whoever is signed in, so the list has to follow.
    this.navigation = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.onNavigated());
  }

  ngOnDestroy(): void {
    this.navigation?.unsubscribe();
  }

  continueLatest(): void {
    const latest = this.latest();

    if (!latest) {
      return;
    }

    // The wizard asks the server whether a create draft was already posted
    // before it restores anything, so that check lives in one place.
    this.router.navigate(['/property/add'], {
      queryParams: AdvertDraftService.wizardQueryParams(latest)
    });
  }

  dismiss(): void {
    this.dismissed.set(true);

    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Blocked storage: hidden until the page reloads, which is near enough.
    }
  }

  private onNavigated(): void {
    this.url.set(this.router.url);
    this.signedIn.set(this.auth.loggedIn());

    if (this.signedIn()) {
      void this.drafts.refresh();
    }
  }

  private static readDismissed(): boolean {
    try {
      return sessionStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  }
}
