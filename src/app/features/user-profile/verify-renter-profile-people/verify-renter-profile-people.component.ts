import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthLoginService } from '../../auth/auth.service';
import { UserService } from '../user.service';

type VerifyStatus = 'loading' | 'success' | 'error';

@Component({
  selector: 'app-verify-renter-profile-people',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './verify-renter-profile-people.component.html',
  styleUrl: './verify-renter-profile-people.component.scss'
})
export class VerifyRenterProfilePeopleComponent {
  status: VerifyStatus = 'loading';
  message = 'Verifying your email...';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private authService: AuthLoginService,
    private userService: UserService
  ) {}

  ngOnInit(): void {
    const token = String(this.route.snapshot.paramMap.get('token') || '').trim();

    if (token === '') {
      this.status = 'error';
      this.message = 'Verification token is missing.';
      return;
    }

    if (!this.authService.loggedIn()) {
      this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url }
      });
      return;
    }

    this.status = 'loading';
    this.message = 'Verifying your email...';

    this.userService.verifyRenterProfilePeople(token)
      .pipe(finalize(() => {
        if (this.status === 'loading') {
          this.status = 'success';
          this.message = 'Person email verified successfully.';
        }
      }))
      .subscribe({
        next: (response) => {
          const isSuccessful = Boolean(
            response?.responseBody?.isSuccessful
            ?? response?.ResponseBody?.IsSuccessful
            ?? response?.isSuccessful
            ?? response?.IsSuccessful
            ?? true
          );

          const description = response?.responseBody?.description
            ?? response?.ResponseBody?.Description
            ?? response?.description
            ?? response?.Description;

          const responseMessage = Array.isArray(description)
            ? String(description[0] || '').trim()
            : String(description || '').trim();

          if (!isSuccessful) {
            this.status = 'error';
            this.message = responseMessage || 'Verification failed. Please try again later.';
            return;
          }

          this.status = 'success';
          this.message = responseMessage || 'Person email verified successfully.';
        },
        error: (error) => {
          const fallback = String(
            error?.error?.responseBody?.description?.[0]
            ?? error?.error?.description?.[0]
            ?? error?.error?.message
            ?? 'Verification failed. The link may be expired or invalid.'
          ).trim();

          this.status = 'error';
          this.message = fallback;
        }
      });
  }
}
