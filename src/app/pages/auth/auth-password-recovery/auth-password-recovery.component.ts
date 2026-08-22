import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { UserService } from '../../../features/user-profile/user.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-auth-password-recovery',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe],
  templateUrl: './auth-password-recovery.component.html',
  styleUrl: './auth-password-recovery.component.scss'
})
export class AuthPasswordRecoveryComponent implements OnInit {
  passwordForm!: FormGroup;
  email = '';
  resetEncryptionCode = '';
  isSubmitting = false;

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private toastr: ToastrService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.route.queryParams.subscribe((params) => {
      this.email = params['email'] || '';
      this.resetEncryptionCode = params['resetEncryptionCode'] || '';
      if (!this.email || !this.resetEncryptionCode) {
        this.toastr.error('Missing reset details. Please request a new reset code.');
        this.router.navigate(['/auth-re-password']);
      }
    });

    this.passwordForm = this.fb.group({
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]]
    });
  }

  resetPassword(event: Event): void {
    event.preventDefault();

    if (this.passwordForm.invalid || !this.email || !this.resetEncryptionCode) {
      this.passwordForm.markAllAsTouched();
      this.toastr.error('Please complete all password fields.');
      return;
    }

    const password = this.passwordForm.get('password')?.value || '';
    const confirmPassword = this.passwordForm.get('confirmPassword')?.value || '';

    if (password !== confirmPassword) {
      this.toastr.error('Password and confirm password must match.');
      return;
    }

    const payload = {
      emailAddress: this.email,
      token: this.resetEncryptionCode,
      code: this.resetEncryptionCode,
      newPassword: confirmPassword
    };

    this.isSubmitting = true;
    this.userService.recoverPassword(payload).subscribe({
      next: () => {
        this.toastr.success('Password reset successful. Please sign in with your new password.');
        this.router.navigate(['/auth-login']);
      },
      error: () => {
        this.toastr.error('Unable to reset password. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      }
    });
  }

  isInvalid(controlName: string): boolean {
    const control = this.passwordForm.get(controlName);
    return !!control && control.invalid && (control.touched || control.dirty);
  }
}
