import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthLoginService } from '../../auth/auth.service';
import { RentalApplicationService } from '../rental-application.service';

@Component({
  selector: 'app-verify-rental-invitation',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './verify-rental-invitation.component.html',
  styleUrl: './verify-rental-invitation.component.scss'
})
export class VerifyRentalInvitationComponent {
  invitationCode = '';
  isVerifying = false;
  verifyDescription = '';
  verifyOk = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private rentalApplicationService: RentalApplicationService
  ) {}

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      this.invitationCode = String(params.get('invitationCode') || '').trim();
      if (!this.invitationCode) {
        this.verifyDescription = 'Invalid invitation code.';
        this.verifyOk = false;
        return;
      }

      if (!this.authService.loggedIn()) {
        this.router.navigate(['/auth/login'], {
          queryParams: { returnUrl: this.router.url }
        });
        return;
      }

      this.verifyInvitation();
    });
  }

  verifyInvitation(): void {
    this.isVerifying = true;
    this.rentalApplicationService.verifyInvitation(this.invitationCode).subscribe({
      next: (response) => {
        this.isVerifying = false;
        this.verifyOk = true;
        this.verifyDescription = String(response?.responseBody?.description || 'Invitation verified. Redirecting...');

        const content = response?.responseBody?.content ?? {};
        const advertId = this.toPositiveNumber(content?.advertId ?? content?.AdvertId);
        const rentalApplication = content?.rentalApplication ?? content?.RentalApplication ?? {};
        const rentalApplicationId = this.toPositiveNumber(
          rentalApplication?.id ?? rentalApplication?.Id ?? rentalApplication?.rentalApplicationId ?? rentalApplication?.RentalApplicationId
        );

        if (!advertId || !rentalApplicationId) {
          this.verifyOk = false;
          this.verifyDescription = 'Invitation is valid, but rental application details are missing.';
          return;
        }

        this.router.navigate(['/rentalApplication/new'], {
          queryParams: {
            advertId,
            rentalApplicationId,
            invitationCode: this.invitationCode,
            attachMode: 1
          }
        });
      },
      error: (err) => {
        this.isVerifying = false;
        this.verifyOk = false;
        this.verifyDescription = this.toMessage(
          err?.error?.responseBody?.description
          ?? err?.error?.description
          ?? err?.error?.message
          ?? 'Invitation verification failed.'
        );
      }
    });
  }

  private toMessage(value: unknown): string {
    if (Array.isArray(value)) {
      return String(value[0] || '').trim() || 'Invitation verification failed.';
    }

    return String(value || '').trim() || 'Invitation verification failed.';
  }

  private toPositiveNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
}
