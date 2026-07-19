import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class LoggedInAuthGuard implements CanActivate {
  constructor(private authService: AuthLoginService, private router: Router) {}

  async canActivate(): Promise<boolean> {
    const localLoggedIn = this.authService.loggedIn();
    const serverLoggedIn = await this.authService.serverLoggedIn().catch(() => false);

    if (localLoggedIn || serverLoggedIn) {
      await this.authService.redirectLoggedInUser();
      return false;
    }

    return true;
  }
}
