import { Injectable } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthLoginService } from '../services/auth/auth.login.service';

@Injectable({
  providedIn: 'root',
})
export class AuthGuard implements CanActivate {
  constructor(private authService: AuthLoginService, private router: Router) {}

  async canActivate(next: ActivatedRouteSnapshot): Promise<boolean> {
    const roles = next.firstChild?.data['roles'] as Array<string>;
    if (roles) {
      const match = await this.authService.isRoleMatch(roles);
      if (match) {
        return true;
      } else {
        //this.alertify.error('Not authorized');
        this.router.navigate(['/unauthorized']);
        return false;
      }
    }
    if (this.authService.loggedIn() == true) {
      return true;
    }

    this.router.navigate(['/home']);
    return false;
  }
}
