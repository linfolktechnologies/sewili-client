import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot } from '@angular/router';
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

  async canActivate(next: ActivatedRouteSnapshot, state: RouterStateSnapshot): Promise<boolean> {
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

    // The server decides, not the local flag.
    //
    // loggedIn() reads a boolean out of local storage. It goes stale in both
    // directions, and when it said "no" for somebody who genuinely had a
    // session this guard bounced them to the home page - which is what an
    // invited person saw instead of the page they were sent to. The cached
    // value is still consulted first, purely to skip a round trip when it
    // already agrees.
    if (this.authService.loggedIn() === true) {
      return true;
    }

    const serverLoggedIn = await this.authService.serverLoggedIn().catch(() => false);

    if (serverLoggedIn) {
      return true;
    }

    // To sign in, carrying where they were going. Bouncing to the home page
    // threw that away and left no sign of what had happened.
    this.router.navigate(['/auth/login'], {
      queryParams: { returnUrl: state.url }
    });

    return false;
  }
}
