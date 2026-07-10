import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { NavbarFullComponent } from '../../../components/navbar-full/navbar-full.component';
import { FooterComponent } from '../../../shared/widgets/footer/footer.component';
import { UserService } from '../../user-profile/user.service';
import { DialogService } from '../../../shared/services/dialog.service';
import {
  AddRentalApplicationDto,
  InvitedRentalApplicationUserDto,
  JoinRentalApplicationDto,
  RentalApplicationService
} from '../rental-application.service';

@Component({
  selector: 'app-rental-application-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarFullComponent, FooterComponent],
  templateUrl: './rental-application-form.component.html',
  styleUrl: './rental-application-form.component.scss'
})
export class RentalApplicationFormComponent {
  advertId = 0;
  rentalApplicationId: number | null = null;
  invitationCode = '';
  isSubmitting = false;
  isEditMode = false;
  isAttachMode = false;
  isLoadingExisting = false;
  invitedUsers: InvitedRentalApplicationUserDto[] = [];

  readonly form;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private rentalApplicationService: RentalApplicationService,
    private userService: UserService,
    private dialogService: DialogService,
    private toastr: ToastrService
  ) {
    this.form = this.fb.group({
      generalStatement: ['', [Validators.maxLength(1000)]],
      expectedMoveInDate: [this.getTodayDateInput(), [Validators.required]],
      expectedRentalAmount: [0, [Validators.required, Validators.min(0)]],
      expectedYearsOfLease: [1, [Validators.required, Validators.min(0.5)]],
      noOfTenants: [1, [Validators.min(1)]],
      inviteEmail: ['', [Validators.email]],
      inviteMobile: ['']
    });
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
    });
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

    this.persistRentalApplication();
  }

  sendInvitation(): void {
    if (this.isAttachMode) {
      return;
    }

    const inviteEmail = String(this.form.value.inviteEmail ?? '').trim();
    const inviteMobile = String(this.form.value.inviteMobile ?? '').trim();

    if (!inviteEmail && !inviteMobile) {
      this.toastr.warning('Enter tenant email or mobile before sending invitation.');
      return;
    }

    if (inviteEmail && this.form.controls.inviteEmail.invalid) {
      this.form.controls.inviteEmail.markAsTouched();
      return;
    }

    this.invitedUsers = [
      ...this.invitedUsers,
      {
        EmailAddress: inviteEmail || null,
        MobilePhone: inviteMobile || null
      }
    ];

    this.form.patchValue({
      inviteEmail: '',
      inviteMobile: ''
    });
  }

  removeInvitation(index: number): void {
    if (this.isAttachMode) {
      return;
    }

    this.invitedUsers = this.invitedUsers.filter((_, i) => i !== index);
  }

  private attachRenterProfile(): void {
    if (!this.invitationCode) {
      this.dialogService.error('Invitation code is missing. Please reopen the verification link.');
      return;
    }

    this.isSubmitting = true;
    this.userService
      .getRenterProfile()
      .pipe(map((dto) => (Number.isFinite(dto.id) && dto.id > 0 ? dto.id : null)))
      .subscribe({
        next: (renterProfileId) => {
          if (!renterProfileId) {
            this.isSubmitting = false;
            this.dialogService.warning('Renter profile not found. Please complete your renter profile first.');
            return;
          }

          const payload: JoinRentalApplicationDto = {
            InvitationCode: this.invitationCode,
            EmailAddress: null,
            MobilePhone: null,
            RenterProfileId: renterProfileId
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
        },
        error: () => {
          this.isSubmitting = false;
          this.dialogService.error('Failed to load renter profile. Please try again.');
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
          expectedYearsOfLease: Number(rentalApplication?.expectedYearsOfLease ?? rentalApplication?.ExpectedYearsOfLease ?? 0),
          noOfTenants: this.toPositiveInt(rentalApplication?.noOfTenants ?? rentalApplication?.NoOfTenants) ?? 1,
          inviteEmail: '',
          inviteMobile: ''
        });

        const users = rentalApplication?.users ?? rentalApplication?.Users ?? [];
        this.invitedUsers = Array.isArray(users)
          ? users.map((user: any) => ({
              EmailAddress: String(user?.emailAddress ?? user?.EmailAddress ?? '').trim() || null,
              MobilePhone: String(user?.mobilePhone ?? user?.MobilePhone ?? '').trim() || null
            }))
          : [];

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

  private persistRentalApplication(): void {
    this.isSubmitting = true;

    const payload: AddRentalApplicationDto = {
      AdvertId: this.advertId,
      GeneralStatement: String(this.form.value.generalStatement ?? '').trim(),
      ExpectedMoveInDate: this.toIsoDate(this.form.value.expectedMoveInDate),
      ExpectedRentalAmount: Number(this.form.value.expectedRentalAmount ?? 0),
      ExpectedYearsOfLease: Number(this.form.value.expectedYearsOfLease ?? 0),
      NoOfTenants: this.toNullableInt(this.form.value.noOfTenants),
      InvitedUsers: this.invitedUsers
    };

    this.rentalApplicationService.addRentalApplication(payload).subscribe({
      next: (response) => {
        this.rentalApplicationId = this.extractRentalApplicationId(response?.responseBody?.content);
        this.isSubmitting = false;
        this.isEditMode = true;

        this.toastr.success('Rental application saved successfully.');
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
}
