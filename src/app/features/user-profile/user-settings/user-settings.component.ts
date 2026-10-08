import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { DialogService } from '../../../shared/services/dialog.service';
import { AccountService, AccountStatus, formatAccountDate } from '../../account/account.service';
import { AccountBlockersComponent } from '../../account/account-blockers/account-blockers.component';
import { I18nService, SiteLanguage } from '../../../shared/i18n/i18n.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { UserPreferenceService } from '../../../shared/i18n/user-preference.service';
import {
  AreaUnit,
  AreaUnitsService,
  BUILDING_UNITS,
  DEFAULT_BUILDING_UNIT,
  DEFAULT_LAND_UNIT,
  LAND_UNITS
} from '../../../shared/services/area-units.service';

@Component({
  selector: 'app-user-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, AccountBlockersComponent],
  templateUrl: './user-settings.component.html',
  styleUrl: './user-settings.component.scss'
})
export class UserSettingsComponent {
  private readonly i18n = inject(I18nService);
  private readonly preferences = inject(UserPreferenceService);
  private readonly account = inject(AccountService);
  private readonly dialog = inject(DialogService);
  private readonly router = inject(Router);
  private readonly toastr = inject(ToastrService);

  /** Public: the template names each unit through it, so the words match the form. */
  readonly units = inject(AreaUnitsService);

  isSaving = false;
  saveNotice = '';
  saveError = '';

  settings = {
    language: 'en',
    areaUnit: DEFAULT_BUILDING_UNIT as AreaUnit,
    landUnit: DEFAULT_LAND_UNIT as AreaUnit,
    theme: 'light',
    contactVisibility: 'show',
  };

  readonly buildingUnitOptions = BUILDING_UNITS;
  readonly landUnitOptions = LAND_UNITS;

  themeOptions = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  contactVisibilityOptions = [
    { value: 'show', label: 'Contact number shown initially' },
    { value: 'hide', label: 'Contact number hidden initially' },
  ];

  /**
   * From the service rather than a list here, so a language added on the server
   * appears in this dropdown without a front-end change - and so it can never
   * disagree with the navbar picker.
   */
  get languageOptions(): SiteLanguage[] {
    return this.i18n.languages();
  }

  ngOnInit(): void {
    this.loadAccountStatus();

    // The live language, not whatever was last written to this blob: the navbar
    // picker can have changed it since, and showing the stale one would make
    // the next save quietly revert the user's choice.
    this.settings.language = this.i18n.current();

    // From the account, not the stored blob: units are a server-side
    // preference now, and the same account on another machine should measure
    // things the same way.
    this.units.load().subscribe(() => {
      this.settings.areaUnit = this.units.buildingUnit();
      this.settings.landUnit = this.units.landUnit();
    });

    const raw = localStorage.getItem('userProfileSettings');
    if (!raw) {
      this.applyTheme(this.settings.theme);
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      this.settings = {
        ...this.settings,
        ...parsed,
        // Language is owned by the i18n service, and the units by the account,
        // so the stored blob does not get to override either.
        language: this.i18n.current(),
        areaUnit: this.settings.areaUnit,
        landUnit: this.settings.landUnit,
      };
    } catch {
      // Keep defaults when storage data is invalid.
    }

    this.applyTheme(this.settings.theme);
  }

  saveSettings(): void {
    this.isSaving = true;
    this.saveNotice = '';
    this.saveError = '';

    localStorage.setItem('userProfileSettings', JSON.stringify(this.settings));
    this.applyTheme(this.settings.theme);

    // Switch the site first: it is instant and local, so the page is already in
    // the new language while the save is still in flight.
    this.i18n.use(this.settings.language).subscribe();

    // Units go to the account too. Applied locally by the service as it saves,
    // so a form opened straight afterwards is already in the chosen unit.
    this.units.save(this.settings.areaUnit, this.settings.landUnit).subscribe();

    this.preferences.saveLanguageAndReport(this.settings.language).subscribe({
      next: () => {
        this.isSaving = false;
        this.saveNotice = this.i18n.t('settings.saved');
      },
      error: () => {
        this.isSaving = false;
        // The language did change and is remembered in this browser; only the
        // account copy failed. Saying so is more useful than a bare error.
        this.saveError = this.i18n.t('settings.saveFailed');
      }
    });
  }

  previewTheme(theme: string): void {
    this.settings.theme = theme;
    this.applyTheme(theme);
  }

  private applyTheme(theme: string): void {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      return;
    }
    root.classList.remove('dark');
  }

  // ---------- account: data, deactivation, deletion ----------

  /**
   * Where the account stands and what blocks deleting it. Null until loaded,
   * and left null if the status cannot be read - then deactivating still
   * works, but deleting waits, because the blockers are what makes the delete
   * button honest.
   */
  accountStatus: AccountStatus | null = null;
  isAccountLoading = true;
  accountLoadFailed = false;
  accountError = '';

  isExporting = false;
  isDeactivating = false;

  /** The delete panel is opened on purpose rather than shown all the time. */
  isDeleteOpen = false;
  deleteConfirmText = '';
  isDeleting = false;

  loadAccountStatus(): void {
    this.isAccountLoading = true;
    this.accountLoadFailed = false;

    this.account.status().subscribe((status) => {
      this.isAccountLoading = false;
      this.accountStatus = status;
      this.accountLoadFailed = !status;
    });
  }

  /** The person works for an agency, so their listings go to its administrator rather than away. */
  get isAgencyEmployee(): boolean {
    return this.accountStatus?.isAgencyMember === true;
  }

  get deletionBlocked(): boolean {
    return (this.accountStatus?.deletionBlockers.length ?? 0) > 0;
  }

  /**
   * The paid period that holds the deletion back, when it is later than the
   * seven days' grace - otherwise it changes nothing and is not mentioned.
   */
  get paidUntilDate(): string {
    const paidUntil = this.accountStatus?.paidUntil;

    if (!paidUntil || new Date(paidUntil).getTime() <= this.graceEnd().getTime()) {
      return '';
    }

    return formatAccountDate(paidUntil, this.i18n.current());
  }

  /**
   * The date the server will most likely pick: seven days from now, or the end
   * of the paid period if that is later. Shown as an expectation only - the
   * server's own date is what the deactivated screen shows once confirmed.
   */
  get expectedDeletionDate(): string {
    const grace = this.graceEnd();
    const paidUntil = this.accountStatus?.paidUntil ? new Date(this.accountStatus.paidUntil) : null;
    const date = paidUntil && !Number.isNaN(paidUntil.getTime()) && paidUntil > grace ? paidUntil : grace;

    return formatAccountDate(date.toISOString(), this.i18n.current());
  }

  /** Exactly DELETE, as the API checks it. Not case-folded: the point is a deliberate act. */
  get canConfirmDeletion(): boolean {
    return !!this.accountStatus
      && !this.deletionBlocked
      && !this.isDeleting
      && this.deleteConfirmText.trim() === 'DELETE';
  }

  downloadData(): void {
    if (this.isExporting) {
      return;
    }

    this.isExporting = true;
    this.accountError = '';

    this.account.downloadExport().subscribe({
      next: () => {
        this.isExporting = false;
        this.toastr.success(this.i18n.t('account.export.done'));
      },
      error: async (error) => {
        this.isExporting = false;
        this.accountError = (await this.account.exportErrorMessage(error)) || this.i18n.t('account.export.failed');
      }
    });
  }

  async deactivate(): Promise<void> {
    if (this.isDeactivating) {
      return;
    }

    // An agency employee's listings can come back two ways - their own
    // reactivation, or an administrator moving them to a colleague - and the
    // second is worth knowing before pressing the button, not after.
    const confirmed = await this.dialog.confirm(
      this.i18n.t(this.isAgencyEmployee ? 'account.deactivate.confirmEmployee' : 'account.deactivate.confirmPrivate'),
      {
        title: this.i18n.t('account.deactivate.confirmTitle'),
        confirmText: this.i18n.t('account.deactivate.confirmButton'),
        cancelText: this.i18n.t('common.cancel')
      }
    );

    if (!confirmed) {
      return;
    }

    this.isDeactivating = true;
    this.accountError = '';

    this.account.deactivate().subscribe({
      next: (status) => {
        this.isDeactivating = false;

        if (!status) {
          this.account.remember('deactivated', null);
        }

        this.router.navigateByUrl('/account/deactivated');
      },
      error: (error) => {
        this.isDeactivating = false;
        this.accountError = error?.message || this.i18n.t('account.deactivate.failed');
      }
    });
  }

  openDelete(): void {
    this.isDeleteOpen = true;
    this.deleteConfirmText = '';
    this.accountError = '';

    // Asked again on opening: a tenancy may have ended, or begun, since the
    // page loaded, and the list below is what decides the button.
    this.loadAccountStatus();
  }

  closeDelete(): void {
    this.isDeleteOpen = false;
    this.deleteConfirmText = '';
  }

  confirmDeletion(): void {
    if (!this.canConfirmDeletion) {
      return;
    }

    this.isDeleting = true;
    this.accountError = '';

    this.account.requestDeletion().subscribe({
      next: (status) => {
        this.isDeleting = false;

        if (!status) {
          this.account.remember('pendingDeletion', null);
        }

        // The deactivated screen shows the date the server chose, and the way
        // to cancel - which is everything the person needs from here on.
        this.router.navigateByUrl('/account/deactivated');
      },
      error: (error) => {
        this.isDeleting = false;

        // A 400 here is the server's list of blockers in a sentence, already
        // safe to show. The list is reloaded too, so the panel matches it.
        this.accountError = error?.message || this.i18n.t('account.delete.failed');
        this.loadAccountStatus();
      }
    });
  }

  private graceEnd(): Date {
    return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  }
}
