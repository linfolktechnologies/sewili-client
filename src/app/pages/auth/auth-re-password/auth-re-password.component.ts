import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import * as feather from 'feather-icons';
import { UserService } from '../../../features/user-profile/user.service';
import { TranslatePipe } from '../../../shared/i18n/translate.pipe';

@Component({
  selector: 'app-auth-re-password',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    ReactiveFormsModule, TranslatePipe],
  templateUrl: './auth-re-password.component.html',
  styleUrl: './auth-re-password.component.scss'
})
export class AuthRePasswordComponent implements
  OnInit, AfterViewInit {
  resetRequestForm!: FormGroup;
  isSubmitting = false;


  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private toastr: ToastrService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.resetRequestForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      confirmEmail: ['', [Validators.required, Validators.email]],
    });
  }

  sendCode(event: Event): void {
    event.preventDefault();

    if (this.resetRequestForm.invalid) {
      this.resetRequestForm.markAllAsTouched();
      this.toastr.error('Please enter a valid email in both fields.');
      return;
    }

    const email = (this.resetRequestForm.get('email')?.value || '').trim();
    const confirmEmail = (this.resetRequestForm.get('confirmEmail')?.value || '').trim();

    if (email.toLowerCase() !== confirmEmail.toLowerCase()) {
      this.toastr.error('Email and confirm email must match.');
      return;
    }

    this.isSubmitting = true;
    this.userService.sendResetEmail(email).subscribe({
      next: () => {
        this.toastr.success('Code sent to your email. Please enter it on the next page.');
        this.router.navigate(['/auth-enter-resetcode'], {
          queryParams: { email }
        });
      },
      error: () => {
        this.toastr.error('Unable to send reset code. Please try again.');
        this.isSubmitting = false;
      },
      complete: () => {
        this.isSubmitting = false;
      }
    });
  }

  isInvalid(controlName: string): boolean {
    const control = this.resetRequestForm.get(controlName);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  ngAfterViewInit() {
    feather.replace();
  }

}