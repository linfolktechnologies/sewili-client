import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { AgencyImageKind, AgencyImageService } from '../../agency-image.service';
import { TenantAgentProfile, TenantAgentService } from '../../../user-profile/agent-dashboard/tenant-agent.service';
import { TranslatePipe } from '../../../../shared/i18n/translate.pipe';
import { I18nService } from '../../../../shared/i18n/i18n.service';
import { DialogService } from '../../../../shared/services/dialog.service';
import {
  AccountBlocker,
  AccountService,
  AccountStatus,
  AgencyLifecycle,
  formatAccountDate
} from '../../../account/account.service';
import { AccountBlockersComponent } from '../../../account/account-blockers/account-blockers.component';

/**
 * The agency's own details and branding.
 *
 * Four images, each with a job: the profile picture and cover that appear on
 * the agency's page and on its people's profiles, the logo stamped on every
 * advert the agency lists, and the watermark that replaces the platform's own
 * on images its staff upload.
 *
 * An image is uploaded as soon as it is chosen, but the profile is not saved
 * until the button is pressed - so a picked file shows in place immediately,
 * and nothing is committed by accident.
 */
@Component({
  selector: 'app-console-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, AccountBlockersComponent],
  templateUrl: './console-settings.component.html',
  // The console's own look comes from the shell; only what is new here.
  styles: [`
    .agency-danger { border: 1px solid #fecaca; }
    .agency-delete {
      margin-top: 1rem;
      padding: 1rem;
      border: 1px solid #fecaca;
      border-radius: 12px;
      background: #fffafa;
    }
    .agency-delete h3 { font-size: 0.9rem; font-weight: 700; margin: 0 0 0.4rem; }
    .agency-delete ul { list-style: disc; padding-left: 1.1rem; margin: 0 0 0.8rem; font-size: 0.82rem; color: #475569; }
    .agency-delete li { margin: 0.25rem 0; }
    .danger-solid { background: #dc2626 !important; border-color: #dc2626 !important; }
  `]
})
export class ConsoleSettingsComponent implements OnInit {
  private readonly tenant = inject(TenantAgentService);
  private readonly images = inject(AgencyImageService);
  private readonly account = inject(AccountService);
  private readonly dialog = inject(DialogService);
  private readonly i18n = inject(I18nService);

  profile: TenantAgentProfile | null = null;

  isLoading = true;
  isSaving = false;
  loadError = '';
  notice = '';

  /** Which image slot is mid-upload, so only that one shows a spinner. */
  uploading: AgencyImageKind | '' = '';
  uploadError = '';

  ngOnInit(): void {
    // Who is asking decides whether the agency's own lifecycle is offered at
    // all. Separate from the profile so a slow one does not hold the other.
    this.tenant.getContext().subscribe({
      next: (context) => {
        this.isPrimaryAdmin = context?.isPrimaryAdmin === true;

        if (this.isPrimaryAdmin) {
          this.loadAgencyState();
        }
      },
      error: () => this.isPrimaryAdmin = false
    });

    this.tenant.getProfile().subscribe({
      next: (profile) => {
        this.isLoading = false;
        this.profile = profile;

        if (!profile) {
          this.loadError = 'The agency profile could not be loaded.';
        }
      },
      error: (error) => {
        this.isLoading = false;
        this.loadError = error?.message || 'The agency profile could not be loaded.';
      }
    });
  }

  choose(kind: AgencyImageKind, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    // Reset the input, or picking the same file twice after a failure is
    // silently ignored by the browser.
    input.value = '';

    if (!file || !this.profile) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      this.uploadError = 'That file is not an image.';
      return;
    }

    // Five megabytes. Above that the upload is slow enough that people assume
    // it has hung, and nothing here needs a file that large.
    if (file.size > 5 * 1024 * 1024) {
      this.uploadError = 'Images must be smaller than 5 MB.';
      return;
    }

    this.uploading = kind;
    this.uploadError = '';
    this.notice = '';

    this.images.upload(kind, this.profile.agentId, file).subscribe({
      next: (url) => {
        this.uploading = '';
        this.apply(kind, url);

        // Saved straight away. An image that shows on the page but vanishes on
        // reload because the form was never submitted is worse than no image.
        this.save(true);
      },
      error: (error) => {
        this.uploading = '';
        this.uploadError = error?.message || 'The image could not be uploaded.';
      }
    });
  }

  clear(kind: AgencyImageKind): void {
    this.apply(kind, null);
    this.save(true);
  }

  /**
   * Empty rather than null when there is no image: the value is bound straight
   * to an img src, which is typed as a string.
   */
  imageOf(kind: AgencyImageKind): string {
    if (!this.profile) {
      return '';
    }

    switch (kind) {
      case 'profile': return this.profile.profileImage ?? '';
      case 'cover': return this.profile.coverImage ?? '';
      case 'watermark': return this.profile.watermarkImage ?? '';
      case 'logo': return this.profile.logoImage ?? '';
    }
  }

  save(quiet = false): void {
    if (!this.profile) {
      return;
    }

    this.isSaving = true;
    this.loadError = '';

    if (!quiet) {
      this.notice = '';
    }

    this.tenant.saveProfile(this.profile).subscribe({
      next: (saved) => {
        this.isSaving = false;

        if (saved) {
          this.profile = saved;
        }

        this.notice = quiet ? 'Image saved.' : 'Your agency details were saved.';
      },
      error: (error) => {
        this.isSaving = false;
        this.loadError = error?.message || 'The changes could not be saved.';
      }
    });
  }

  private apply(kind: AgencyImageKind, url: string | null): void {
    if (!this.profile) {
      return;
    }

    switch (kind) {
      case 'profile': this.profile.profileImage = url; break;
      case 'cover': this.profile.coverImage = url; break;
      case 'watermark': this.profile.watermarkImage = url; break;
      case 'logo': this.profile.logoImage = url; break;
    }
  }

  // ---------- closing or pausing the agency (primary administrator only) ----------

  /**
   * Shown to the primary administrator and nobody else. The endpoints refuse
   * everyone else with a 403, and an administrator who is not the primary one
   * offered a button that can only be refused is the thing a menu is for
   * avoiding.
   */
  isPrimaryAdmin = false;

  /** The caller's own account status, which carries the agency's. */
  accountStatus: AccountStatus | null = null;
  isAgencyLoading = false;
  agencyLoadFailed = false;
  agencyError = '';
  agencyNotice = '';
  isAgencyBusy = false;

  isAgencyDeleteOpen = false;
  agencyDeleteConfirmText = '';

  private loadAgencyState(): void {
    this.isAgencyLoading = true;
    this.agencyLoadFailed = false;

    this.account.status().subscribe((status) => {
      this.isAgencyLoading = false;
      this.accountStatus = status;
      this.agencyLoadFailed = !status?.agency;
    });
  }

  retryAgencyState(): void {
    this.loadAgencyState();
  }

  get agency(): AgencyLifecycle | null {
    return this.accountStatus?.agency ?? null;
  }

  get agencyBlockers(): AccountBlocker[] {
    return this.accountStatus?.agencyDeletionBlockers ?? [];
  }

  get agencyDeletionDate(): string {
    return formatAccountDate(this.agency?.deletionScheduledFor, this.i18n.current());
  }

  /** Exactly DELETE, as the API checks it. */
  get canConfirmAgencyDeletion(): boolean {
    return !!this.agency
      && this.agencyBlockers.length === 0
      && !this.isAgencyBusy
      && this.agencyDeleteConfirmText.trim() === 'DELETE';
  }

  async deactivateAgency(): Promise<void> {
    const confirmed = await this.dialog.confirm(this.i18n.t('account.agency.deactivateConfirm'), {
      title: this.i18n.t('account.agency.deactivateConfirmTitle'),
      confirmText: this.i18n.t('account.agency.deactivate'),
      cancelText: this.i18n.t('common.cancel')
    });

    if (confirmed) {
      this.runAgencyAction(this.account.deactivateAgency(), 'account.agency.deactivatedNotice');
    }
  }

  /** Also how a scheduled deletion is called off - the same act, as for a person. */
  reactivateAgency(): void {
    this.runAgencyAction(this.account.reactivateAgency(), 'account.agency.reactivatedNotice');
  }

  openAgencyDelete(): void {
    this.isAgencyDeleteOpen = true;
    this.agencyDeleteConfirmText = '';
    this.agencyError = '';

    // Asked again: a tenancy may have ended or begun since the page loaded,
    // and the list is what decides the button.
    this.loadAgencyState();
  }

  closeAgencyDelete(): void {
    this.isAgencyDeleteOpen = false;
    this.agencyDeleteConfirmText = '';
  }

  confirmAgencyDeletion(): void {
    if (!this.canConfirmAgencyDeletion) {
      return;
    }

    this.runAgencyAction(this.account.requestAgencyDeletion(), 'account.agency.deletionScheduledNotice', true);
  }

  private runAgencyAction(request: Observable<AccountStatus | null>, noticeKey: string, isDeletion = false): void {
    if (this.isAgencyBusy) {
      return;
    }

    this.isAgencyBusy = true;
    this.agencyError = '';
    this.agencyNotice = '';

    request.subscribe({
      next: (status) => {
        this.isAgencyBusy = false;
        this.closeAgencyDelete();

        if (status) {
          this.accountStatus = status;
        } else {
          this.loadAgencyState();
        }

        this.agencyNotice = this.i18n.t(noticeKey, { date: this.agencyDeletionDate });
      },
      error: (error) => {
        this.isAgencyBusy = false;

        // The API's own sentence where it gave one - for a blocked deletion,
        // which tenancies - already made safe by the interceptor.
        this.agencyError = error?.message || this.i18n.t('account.agency.failed');

        if (isDeletion) {
          this.loadAgencyState();
        }
      }
    });
  }
}
