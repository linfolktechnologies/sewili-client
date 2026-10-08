import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { SessionRefreshService } from '../../../core/auth/session-refresh.service';
import { I18nService } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { AccountService, AccountState, AccountStatus, formatAccountDate } from '../account.service';

/**
 * The one screen a deactivated account sees.
 *
 * Three ways out and nothing else: come back (which, for an account waiting to
 * be deleted, is cancelling the deletion), take a copy of the data, or sign
 * out. Reached from sign-in when the response says the account is held, and
 * from accountActiveGuard for anybody already signed in.
 *
 * Draws straight away from what the tab already knows, then asks the server -
 * so the date shown is the real one even when the sign-in response did not
 * carry it, and somebody reactivated from another device is let straight back
 * in rather than shown a screen that is no longer true.
 */
@Component({
  selector: 'app-account-deactivated',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  templateUrl: './account-deactivated.component.html'
})
export class AccountDeactivatedComponent implements OnInit {
  private readonly account = inject(AccountService);
  private readonly session = inject(SessionRefreshService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);
  private readonly i18n = inject(I18nService);
  private readonly platformId = inject(PLATFORM_ID);

  state: AccountState = 'deactivated';
  deletionScheduledFor: string | null = null;
  status: AccountStatus | null = null;

  isReactivating = false;
  isExporting = false;
  error = '';

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    // Nobody signed in has no account to reactivate. Sent to sign in, which
    // brings them back here if the account they sign in to is held.
    if (!this.session.looksSignedIn()) {
      this.router.navigate(['/auth/login'], { replaceUrl: true });
      return;
    }

    const known = this.account.known();

    if (known) {
      this.state = known.state;
      this.deletionScheduledFor = known.deletionScheduledFor;
    }

    this.account.status().subscribe((status) => {
      if (!status) {
        return;
      }

      this.status = status;
      this.state = status.state;
      this.deletionScheduledFor = status.deletionScheduledFor;

      if (status.state === 'active') {
        this.continueToSite();
      }
    });
  }

  get isPendingDeletion(): boolean {
    return this.state === 'pendingDeletion';
  }

  get deletionDate(): string {
    return formatAccountDate(this.deletionScheduledFor, this.i18n.current());
  }

  reactivate(): void {
    if (this.isReactivating) {
      return;
    }

    this.isReactivating = true;
    this.error = '';

    this.account.reactivate().subscribe({
      next: (status) => {
        this.isReactivating = false;

        // An answer without a readable status is still a success; the guard
        // would only send them back here if this were left as it was.
        if (!status) {
          this.account.remember('active', null);
        }

        this.toastr.success(this.i18n.t('account.held.reactivated'));
        this.continueToSite();
      },
      error: (error) => {
        this.isReactivating = false;

        // The API's own sentence where it gave one (already safe: see ApiError).
        this.error = error?.message || this.i18n.t('account.held.reactivateFailed');
      }
    });
  }

  downloadData(): void {
    if (this.isExporting) {
      return;
    }

    this.isExporting = true;
    this.error = '';

    this.account.downloadExport().subscribe({
      next: () => {
        this.isExporting = false;
        this.toastr.success(this.i18n.t('account.export.done'));
      },
      error: async (error) => {
        this.isExporting = false;
        this.error = (await this.account.exportErrorMessage(error)) || this.i18n.t('account.export.failed');
      }
    });
  }

  private continueToSite(): void {
    this.router.navigateByUrl(this.account.consumeReturnUrl() || '/home', { replaceUrl: true });
  }
}
