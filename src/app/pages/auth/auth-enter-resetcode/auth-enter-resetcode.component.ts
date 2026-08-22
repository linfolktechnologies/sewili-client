import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { UserService } from '../../../features/user-profile/user.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-auth-enter-resetcode',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe],
  templateUrl: './auth-enter-resetcode.component.html',
  styleUrl: './auth-enter-resetcode.component.scss'
})
export class AuthEnterResetcodeComponent implements OnInit {
  codeForm!: FormGroup;
  email = '';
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
      if (!this.email) {
        this.toastr.error('Missing email for reset flow.');
        this.router.navigate(['/auth-re-password']);
      }
    });

    this.codeForm = this.fb.group({
      code: ['', Validators.required]
    });
  }

  submitCode(event: Event): void {
    event.preventDefault();

    if (this.codeForm.invalid || !this.email) {
      this.codeForm.markAllAsTouched();
      this.toastr.error('Please enter the reset code sent to your email.');
      return;
    }

    const payload = {
      code: String(this.codeForm.get('code')?.value || '').trim(),
      email: this.email
    };

    this.isSubmitting = true;
    this.userService.getRecoveryRight(payload).subscribe({
      next: (response: any) => {
        const resetEncryptionCode = response?.responseBody?.content?.resetEncryptionCode;

        if (!resetEncryptionCode) {
          this.toastr.error('Unable to validate code. Please try again.');
          return;
        }

        this.toastr.success('Code verified. Continue to reset your password.');
        this.router.navigate(['/auth-password-recovery'], {
          queryParams: {
            email: this.email,
            resetEncryptionCode
          }
        });
      },
      error: () => {
        this.toastr.error('Invalid reset code. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      }
    });
  }

  isInvalid(controlName: string): boolean {
    const control = this.codeForm.get(controlName);
    return !!control && control.invalid && (control.touched || control.dirty);
  }
}
