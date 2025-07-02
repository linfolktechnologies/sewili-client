import { Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class LoggedInAuthGuard implements CanActivate {
  constructor(private authService: AuthLoginService, private router: Router) {}

  canActivate(): boolean {
    if (this.authService.loggedIn()) {
      this.router.navigate(['/index-five']);
      return false;
    } else {
      return true;
    }
  }
}
