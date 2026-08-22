import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';

@Injectable({
  providedIn: 'root',
})
export class LoggedInAuthGuard implements CanActivate {
  constructor(private authService: AuthLoginService, private router: Router) {}

  async canActivate(route: ActivatedRouteSnapshot): Promise<boolean> {
    // The server's answer decides. The local flag is a cached guess and is only
    // consulted to avoid a round trip when it already says no.
    const serverLoggedIn = await this.authService.serverLoggedIn().catch(() => false);

    if (serverLoggedIn) {
      // Carried through rather than dropped. Somebody sent here with a
      // returnUrl was on their way somewhere; ignoring it landed them on the
      // home page wondering what had happened to the thing they clicked.
      const returnUrl = route.queryParamMap.get('returnUrl');
      await this.authService.redirectLoggedInUser(returnUrl);
      return false;
    }

    return true;
  }
}
