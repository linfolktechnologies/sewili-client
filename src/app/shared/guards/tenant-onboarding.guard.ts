import { Injectable } from '@angular/core';
import { CanActivate } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class TenantOnboardingGuard implements CanActivate {
  constructor(private authService: AuthLoginService) {}

  canActivate(): boolean {
    if (!this.authService.loggedIn()) {
      return true;
    }

    if (!this.authService.requiresForcedAgentOnboarding()) {
      return true;
    }

    this.authService.redirectToForcedAgentOnboarding();
    return false;
  }
}
