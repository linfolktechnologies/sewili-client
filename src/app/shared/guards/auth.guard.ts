import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AuthLoginService } from '../../features/auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class AuthGuard implements CanActivate {
  constructor(
    private authService: AuthLoginService,
    private router: Router,
    private alertify: ToastrService
  ) {}

  async canActivate(next: ActivatedRouteSnapshot): Promise<boolean> {
    const roles = next.firstChild?.data['roles'] as Array<string>;
    if (roles) {
      const match = await this.authService.isRoleMatch(roles);
      if (match) {
        return true;
      } else {
        this.alertify.error('Not authorized');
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
