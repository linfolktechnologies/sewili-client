import { CommonModule } from '@angular/common';
import { Component, HostListener } from '@angular/core';
import { FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { RenterProfileSummaryDto } from '../../../shared/models/renter-profile.model';
import { getStoredRenterProfileCode, getStoredRenterProfileCompletionPercent, getStoredRenterProfileId, syncRenterProfileSummaryToStorage } from '../../user-profile/user-renter-profile/renter-profile-sections';
import { UserService } from '../../user-profile/user.service';
import { DialogService } from '../../../shared/services/dialog.service';
import { AdvertService } from '../../advert/advert.service';
import {
  AddRentalApplicationDto,
  InvitedRentalApplicationUserDto,
  JoinRentalApplicationDto,
  RentalApplicationService
} from '../rental-application.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';
import { DatePickerComponent } from '../../../shared/widgets/date-picker/date-picker.component';

@Component({
  selector: 'app-rental-application-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, FooterComponent, TranslatePipe, DatePickerComponent],
  templateUrl: './rental-application-form.component.html',
  styleUrl: './rental-application-form.component.scss'
})
export class RentalApplicationFormComponent {
  /**
   * Today as yyyy-MM-dd, for the date pickers' bounds.
   *
   * Computed once per instance rather than in the template: a getter called
   * from a binding runs on every change detection pass, and this is a constant
   * for the life of the screen.
   */
  readonly todayIso = new Date().toISOString().slice(0, 10);

  private readonly renterProfileMinimumCompletion = 50;
  readonly renterProfileMinimumCompletionTarget = this.renterProfileMinimumCompletion;
  readonly leaseYearOptions = [1, 2, 3, 4];
  readonly tenantCountOptions = [0, 1, 2, 3, 4];
  advertId = 0;
  rentalApplicationId: number | null = null;
  invitationCode = '';
  isSubmitting = false;
  isEditMode = false;
  isAttachMode = false;
  isLoadingExisting = false;
  renterProfileId: number | null = null;
  renterProfileCompletionPercent = 0;
  renterProfileMeetsRequirement = true;
  renterProfileRequirementMessage = '';
  advertisedRentalAmount: number | null = null;
  minimumExpectedRentalAmount = 0;
  readonly renterProfileFormUrl = '/user-profile/renter-profile/personal-details';

  readonly form;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private advertService: AdvertService,
    private rentalApplicationService: RentalApplicationService,
    private userService: UserService,
    private dialogService: DialogService,
    private toastr: ToastrService
  ) {
    this.form = this.fb.group({
      generalStatement: ['', [Validators.maxLength(1000)]],
      expectedMoveInDate: [this.getTodayDateInput(), [Validators.required]],
      expectedRentalAmount: [0, [Validators.required, Validators.min(0)]],
      expectedYearsOfLease: [1, [Validators.required, Validators.min(1), Validators.max(4)]],
      noOfTenants: [1, [Validators.required, Validators.min(0), Validators.max(4)]],
      tenantEmails: this.fb.array([])
    });

    this.syncTenantEmailControls(1);
  }

  get tenantEmails(): FormArray {
    return this.form.get('tenantEmails') as FormArray;
  }

  get tenantEmailControls(): FormControl[] {
    return this.tenantEmails.controls as FormControl[];
  }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const advertId = Number(params.get('advertId') || 0);
      this.advertId = Number.isFinite(advertId) ? advertId : 0;
      this.rentalApplicationId = this.toPositiveInt(params.get('rentalApplicationId'));
      this.invitationCode = String(params.get('invitationCode') || '').trim();
      this.isAttachMode = params.get('attachMode') === '1';

      if (this.advertId <= 0) {
        this.dialogService.error('Invalid advert selected for rental application.').then(() => {
          this.router.navigate(['/advert/explore']);
        });
        return;
      }

      if (this.rentalApplicationId) {
        this.isEditMode = true;
        this.loadRentalApplicationForEdit(this.rentalApplicationId);
      } else {
        this.isEditMode = false;
        this.toggleAttachModeControls();
      }

      this.loadAdvertPricingRules();

      this.hydrateRenterProfileStatusFromStorage();
      this.loadRenterProfileStatus();

      if (this.isAttachMode) {
        this.applyRenterProfileEligibility();
      }
    });
  }

  @HostListener('window:focus')
  onWindowFocus(): void {
    this.refreshRenterProfileStatus();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.refreshRenterProfileStatus();
    }
  }

  @HostListener('window:storage', ['$event'])
  onStorageChange(event: StorageEvent): void {
    if (!event.key || [
      'renterProfileId',
      'renterProfileCode',
      'renterProfileCompletionPercent',
      'renterProfileMiniForms',
      'renterProfileProgress'
    ].includes(event.key)) {
      this.hydrateRenterProfileStatusFromStorage();
    }
  }

  setExpectedYearsOfLease(value: number): void {
    if (this.isAttachMode) {
      return;
    }

    this.form.patchValue({ expectedYearsOfLease: this.clampSelectionOption(value) });
    this.form.controls.expectedYearsOfLease.markAsTouched();
  }

  setNoOfTenants(value: number): void {
    if (this.isAttachMode) {
      return;
    }

    const normalized = this.clampTenantCountOption(value);
    this.form.patchValue({ noOfTenants: normalized });
    this.syncTenantEmailControls(normalized, this.tenantEmails.getRawValue());
    this.form.controls.noOfTenants.markAsTouched();
  }

  isExpectedYearsSelected(value: number): boolean {
    return Number(this.form.value.expectedYearsOfLease ?? 0) === value;
  }

  isTenantCountSelected(value: number): boolean {
    return Number(this.form.value.noOfTenants ?? 0) === value;
  }

  getTenantCountOptionLabel(value: number): string {
    return value === 0 ? 'Only me' : String(value);
  }

  getTenantEmailControl(index: number): FormControl<string | null> {
    return this.tenantEmailControls[index];
  }

  isTenantEmailInvalid(index: number): boolean {
    const control = this.getTenantEmailControl(index);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  isSaveApplicationDisabled(): boolean {
    if (this.isAttachMode) {
      return this.isSubmitting || !this.renterProfileMeetsRequirement;
    }

    // The same renter profile requirement the invited tenant has.
    //
    // Only the invitee was held to it, so whoever applied first could submit
    // at ten per cent while the person they invited was stopped at forty-nine.
    // The owner then received an application whose main applicant had told them
    // almost nothing - which is the one profile on it they most need.
    return this.isSubmitting
      || this.advertId <= 0
      || this.form.invalid
      || !this.renterProfileMeetsRequirement;
  }

  shouldShowExpectedAmountConstraint(): boolean {
    return Number.isFinite(this.advertisedRentalAmount ?? NaN) && (this.advertisedRentalAmount ?? 0) > 0;
  }

  isExpectedRentalAmountInvalid(): boolean {
    const control = this.form.controls.expectedRentalAmount;
    return control.invalid && (control.touched || control.dirty);
  }

  isExpectedRentalAmountBelowMinimum(): boolean {
    return this.form.controls.expectedRentalAmount.hasError('min') && this.shouldShowExpectedAmountConstraint();
  }

  getRenterProfileCompletionProgressWidth(): string {
    const normalized = Math.max(0, Math.min(100, Number(this.renterProfileCompletionPercent || 0)));
    return `${normalized}%`;
  }

  saveApplication(): void {
    if (this.isAttachMode) {
      this.attachRenterProfile();
      return;
    }

    if (this.form.invalid || this.advertId <= 0) {
      this.form.markAllAsTouched();
      return;
    }

    // Checked here as well as on the button. Disabling a control is a courtesy;
    // it is not a rule, and this is the same rule the invited tenant meets.
    if (!this.renterProfileMeetsRequirement) {
      this.dialogService.warning(
        this.renterProfileRequirementMessage
        || 'Renterprofile not exist or not complete, please create/update renterprofile');
      return;
    }

    this.persistRentalApplication();
  }

  private attachRenterProfile(): void {
    if (!this.invitationCode) {
      this.dialogService.error('Invitation code is missing. Please reopen the verification link.');
      return;
    }

    if (!this.renterProfileMeetsRequirement || !this.renterProfileId) {
      this.dialogService.warning(this.renterProfileRequirementMessage || 'Renterprofile not exist or not complete, please create/update renterprofile');
      return;
    }

    this.isSubmitting = true;
    const payload: JoinRentalApplicationDto = {
      InvitationCode: this.invitationCode,
      EmailAddress: null,
      MobilePhone: null,
      RenterProfileId: this.renterProfileId
    };

    this.rentalApplicationService.joinRentalApplication(payload).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.toastr.success('Renter profile attached successfully.');
        this.router.navigate(['/user-profile/applications']);
      },
      error: (err) => {
        this.isSubmitting = false;
        const message = String(
          err?.error?.responseBody?.description || err?.error?.message || 'Failed to attach renter profile.'
        );
        this.dialogService.error(message);
      }
    });
  }

  private loadRentalApplicationForEdit(rentalApplicationId: number): void {
    this.isLoadingExisting = true;
    this.rentalApplicationService.getRentalApplication(rentalApplicationId).subscribe({
      next: (response) => {
        this.isLoadingExisting = false;
        const content = response?.responseBody?.content ?? response ?? {};
        const rentalApplication = content?.rentalApplication ?? content?.RentalApplication ?? content;

        const resolvedAdvertId = this.toPositiveInt(rentalApplication?.advertId ?? rentalApplication?.AdvertId ?? content?.advertId ?? content?.AdvertId);
        if (resolvedAdvertId) {
          this.advertId = resolvedAdvertId;
        }

        this.form.patchValue({
          generalStatement: String(rentalApplication?.generalStatement ?? rentalApplication?.GeneralStatement ?? '').trim(),
          expectedMoveInDate: this.toDateInput(rentalApplication?.expectedMoveInDate ?? rentalApplication?.ExpectedMoveInDate),
          expectedRentalAmount: Number(rentalApplication?.expectedRentalAmount ?? rentalApplication?.ExpectedRentalAmount ?? 0),
          expectedYearsOfLease: this.clampSelectionOption(rentalApplication?.expectedYearsOfLease ?? rentalApplication?.ExpectedYearsOfLease),
          noOfTenants: this.clampTenantCountOption(rentalApplication?.noOfTenants ?? rentalApplication?.NoOfTenants)
        });

        const users = rentalApplication?.users ?? rentalApplication?.Users ?? [];
        const invitedEmails = Array.isArray(users)
          ? users.map((user: any) => String(user?.emailAddress ?? user?.EmailAddress ?? '').trim())
          : [];

        this.syncTenantEmailControls(
          this.clampTenantCountOption(rentalApplication?.noOfTenants ?? rentalApplication?.NoOfTenants),
          invitedEmails
        );

        this.toggleAttachModeControls();
      },
      error: (err) => {
        this.isLoadingExisting = false;
        const message = String(
          err?.error?.responseBody?.description || err?.error?.message || 'Failed to load rental application.'
        );
        this.dialogService.error(message);
      }
    });
  }

  private toggleAttachModeControls(): void {
    if (this.isAttachMode) {
      this.form.disable({ emitEvent: false });
      return;
    }

    this.form.enable({ emitEvent: false });
  }

  private loadRenterProfileStatus(): void {
    this.userService.getRenterProfile().subscribe({
      next: (dto) => {
        syncRenterProfileSummaryToStorage(dto, { overwriteAddressesWhenEmpty: true });
        this.renterProfileId = Number.isFinite(dto.id) && dto.id > 0 ? dto.id : null;
        this.renterProfileCompletionPercent = getStoredRenterProfileCompletionPercent();
        this.applyRenterProfileEligibility();
      },
      error: () => {
        this.hydrateRenterProfileStatusFromStorage();
        if (!this.renterProfileId) {
          this.renterProfileCompletionPercent = 0;
        }
        this.applyRenterProfileEligibility();
      }
    });
  }

  private refreshRenterProfileStatus(): void {
    this.hydrateRenterProfileStatusFromStorage();
    this.loadRenterProfileStatus();
  }

  /**
   * Whether this account's renter profile is complete enough to apply.
   *
   * Named for the requirement rather than for attaching, because it governs
   * both paths. It read "canAttach" and lived among methods called
   * "...AttachMode...", so it looked like the invited tenant's business alone -
   * and the first applicant was let through with whatever they had.
   */
  private hydrateRenterProfileStatusFromStorage(): void {
    const storedRenterProfileId = getStoredRenterProfileId();
    const storedCompletionPercent = getStoredRenterProfileCompletionPercent();
    const storedRenterProfileCode = getStoredRenterProfileCode();

    this.renterProfileId = storedRenterProfileId;
    this.renterProfileCompletionPercent = storedCompletionPercent;
    this.renterProfileMeetsRequirement = !!storedRenterProfileId
      && !!storedRenterProfileCode
      && storedCompletionPercent >= this.renterProfileMinimumCompletion;
    this.renterProfileRequirementMessage = this.renterProfileMeetsRequirement
      ? ''
      : 'Renterprofile not exist or not complete, please create/update renterprofile';
  }

  private applyRenterProfileEligibility(): void {
    const storedRenterProfileCode = getStoredRenterProfileCode();
    this.renterProfileMeetsRequirement = !!this.renterProfileId
      && !!storedRenterProfileCode
      && this.renterProfileCompletionPercent >= this.renterProfileMinimumCompletion;
    this.renterProfileRequirementMessage = this.renterProfileMeetsRequirement
      ? ''
      : 'Renterprofile not exist or not complete, please create/update renterprofile';
  }

  private toDateInput(value: unknown): string {
    const raw = String(value || '').trim();
    if (!raw) {
      return this.getTodayDateInput();
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      return this.getTodayDateInput();
    }

    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private toPositiveInt(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }

  private clampSelectionOption(value: unknown): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return 1;
    }

    return Math.min(4, Math.max(1, Math.trunc(parsed)));
  }

  private loadAdvertPricingRules(): void {
    if (!Number.isFinite(this.advertId) || this.advertId <= 0) {
      this.applyExpectedRentalAmountRules(null);
      return;
    }

    this.advertService.getAdvertById(String(this.advertId)).subscribe({
      next: (response) => {
        const content = response?.responseBody?.content ?? response ?? {};
        const advertisedAmount = this.resolveAdvertisedRentalAmount(content);
        this.applyExpectedRentalAmountRules(advertisedAmount);
      },
      error: () => {
        this.applyExpectedRentalAmountRules(null);
      }
    });
  }

  private resolveAdvertisedRentalAmount(content: any): number | null {
    const advert = content?.advert ?? content?.Advert ?? content;
    const property = advert?.property ?? advert?.Property ?? {};

    const candidates = [
      advert?.minimumPrice,
      advert?.MinimumPrice,
      advert?.minimumValue,
      advert?.MinimumValue,
      advert?.price,
      advert?.Price,
      property?.value,
      property?.Value,
      content?.minimumPrice,
      content?.MinimumPrice,
      content?.minimumValue,
      content?.MinimumValue,
      content?.price,
      content?.Price
    ];

    for (const candidate of candidates) {
      const numeric = this.toNullableNumber(candidate);
      if (numeric !== null && numeric > 0) {
        return numeric;
      }
    }

    return null;
  }

  private applyExpectedRentalAmountRules(advertisedAmount: number | null): void {
    this.advertisedRentalAmount = advertisedAmount;
    this.minimumExpectedRentalAmount = advertisedAmount && advertisedAmount > 0
      ? Number((advertisedAmount * 0.8).toFixed(2))
      : 0;

    const control = this.form.controls.expectedRentalAmount;
    control.setValidators([
      Validators.required,
      Validators.min(this.minimumExpectedRentalAmount)
    ]);
    control.updateValueAndValidity({ emitEvent: false });

    if (!this.isEditMode && advertisedAmount && advertisedAmount > 0) {
      const currentValue = Number(control.value ?? 0);
      if (!Number.isFinite(currentValue) || currentValue <= 0) {
        control.setValue(advertisedAmount);
      }
    }
  }

  private clampTenantCountOption(value: unknown): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return 0;
    }

    return Math.min(4, Math.max(0, Math.trunc(parsed)));
  }

  private syncTenantEmailControls(count: number, seededEmails: Array<string | null | undefined> = []): void {
    const normalizedCount = this.clampTenantCountOption(count);
    while (this.tenantEmails.length > normalizedCount) {
      this.tenantEmails.removeAt(this.tenantEmails.length - 1);
    }

    for (let index = 0; index < normalizedCount; index += 1) {
      const nextValue = String(seededEmails[index] ?? '').trim() || null;
      const existingControl = this.tenantEmails.at(index) as FormControl | null;

      if (existingControl) {
        existingControl.setValue(nextValue, { emitEvent: false });
      } else {
        this.tenantEmails.push(this.createTenantEmailControl(nextValue));
      }
    }
  }

  private createTenantEmailControl(value?: string | null): FormControl {
    return new FormControl(String(value ?? '').trim() || null, {
      validators: [Validators.required, Validators.email]
    });
  }

  private buildInvitedUsers(): InvitedRentalApplicationUserDto[] {
    return this.tenantEmails.getRawValue().map((email) => ({
      EmailAddress: String(email ?? '').trim() || null,
      MobilePhone: null
    }));
  }

  private persistRentalApplication(): void {
    this.isSubmitting = true;

    const payload: AddRentalApplicationDto = {
      AdvertId: this.advertId,
      GeneralStatement: String(this.form.value.generalStatement ?? '').trim(),
      ExpectedMoveInDate: this.toIsoDate(this.form.value.expectedMoveInDate),
      ExpectedRentalAmount: Number(this.form.value.expectedRentalAmount ?? 0),
      ExpectedYearsOfLease: Number(this.form.value.expectedYearsOfLease ?? 0),
      NoOfTenants: this.toNullableInt(this.form.value.noOfTenants),
      InvitedUsers: this.buildInvitedUsers()
    };

    this.rentalApplicationService.addRentalApplication(payload).subscribe({
      next: (response) => {
        this.rentalApplicationId = this.extractRentalApplicationId(response?.responseBody?.content);
        this.isSubmitting = false;
        this.isEditMode = true;

        this.toastr.success('Rental application saved successfully.');

        // Off to the list, the same place attaching a renter profile lands.
        // Staying put left a saved application on screen still looking like a
        // form to fill in, with no sign of where it went - and the only way to
        // confirm it existed was to navigate away and hope.
        this.router.navigate(['/user-profile/applications']);
      },
      error: (err) => {
        this.isSubmitting = false;
        const message = String(err?.error?.responseBody?.description || err?.error?.message || 'Failed to save rental application.');
        this.dialogService.error(message);
      }
    });
  }

  private extractRentalApplicationId(content: any): number | null {
    const idCandidate = content?.id ?? content?.Id ?? content?.rentalApplicationId ?? content?.RentalApplicationId;
    const parsed = Number(idCandidate);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private getTodayDateInput(): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private toIsoDate(value: unknown): string {
    const date = new Date(String(value || this.getTodayDateInput()));
    if (Number.isNaN(date.getTime())) {
      return new Date().toISOString();
    }
    return date.toISOString();
  }

  private toNullableInt(value: unknown): number | null {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return Math.trunc(parsed);
  }

  private toNullableNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
}
