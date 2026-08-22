import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../../../features/auth/auth.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-auth-social-set-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe],
  templateUrl: './auth-social-set-password.component.html',
  styleUrl: './auth-social-set-password.component.scss'
})
export class AuthSocialSetPasswordComponent implements OnInit {
  setPasswordForm!: FormGroup;
  setPasswordToken = '';
  returnUrl = '';
  isSubmitting = false;
  private pendingSocialProfile: {
    userCode?: string;
    username?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    name?: string;
    provider?: 'Google' | 'Facebook';
  } | null = null;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private toastr: ToastrService,
    private authService: AuthLoginService
  ) {}

  ngOnInit(): void {
    this.setPasswordToken = String(this.route.snapshot.queryParamMap.get('token') || '').trim();
    this.returnUrl = String(this.route.snapshot.queryParamMap.get('returnUrl') || '').trim();
    this.pendingSocialProfile = this.authService.getPendingSocialUserProfile();

    this.setPasswordForm = this.fb.group({
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]],
    });
  }

  submit(event: Event): void {
    event.preventDefault();

    this.setPasswordForm.markAllAsTouched();
    if (!this.setPasswordToken) {
      this.toastr.error('Missing set password token. Please start social login again.');
      return;
    }

    if (this.setPasswordForm.invalid) {
      return;
    }

    const newPassword = String(this.setPasswordForm.get('newPassword')?.value || '');
    const confirmPassword = String(this.setPasswordForm.get('confirmPassword')?.value || '');

    if (newPassword !== confirmPassword) {
      this.toastr.error('Passwords do not match.');
      return;
    }

    this.isSubmitting = true;
    const payload = {
      setPasswordToken: this.setPasswordToken,
      newPassword,
      username: String(this.pendingSocialProfile?.username || '').trim(),
      email: String(this.pendingSocialProfile?.email || '').trim(),
      firstName: String(this.pendingSocialProfile?.firstName || '').trim(),
      lastName: String(this.pendingSocialProfile?.lastName || '').trim(),
      name: String(this.pendingSocialProfile?.name || '').trim(),
      provider: this.pendingSocialProfile?.provider,
    };

    this.authService.setPassword(payload).subscribe({
      next: () => {
        this.authService.setForceAgentOnboarding(true);
        this.toastr.success('Password has been set. Continue with account setup.');
        this.router.navigate(['/auth-signup'], {
          queryParams: {
            ...(this.returnUrl ? { returnUrl: this.returnUrl } : {}),
            forceAgentOnboarding: 'true',
            ...(this.pendingSocialProfile?.userCode
              ? { userCode: String(this.pendingSocialProfile.userCode).trim() }
              : {}),
          },
        });
      },
      error: (error) => {
        const message = String(error?.error?.message || error?.message || '').trim();
        this.toastr.error(message || 'Unable to set password. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      },
    });
  }
}
