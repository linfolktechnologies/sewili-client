import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';

/**
 * Keeps an unverified account on the verification page.
 *
 * Signing up leaves an account that exists and can log in but has proven
 * nothing, and the loop that closes is the obvious one: close the tab, log in
 * again tomorrow, and land back on the code entry page rather than inside a
 * site the account is not entitled to use yet.
 *
 * Only asked of signed-in visitors. A stranger reading listings is not
 * unverified, they are anonymous, and sending them to a verification page for
 * an account they do not have would be nonsense.
 *
 * The server refuses whatever an unverified account tries regardless. This is
 * so the refusal reads as a step to finish rather than as the site being broken.
 */
export const emailVerifiedGuard: CanActivateFn = async (_route, state): Promise<boolean | UrlTree> => {
  const auth = inject(AuthLoginService);
  const router = inject(Router);

  if (isExempt(state.url)) {
    return true;
  }

  const loggedIn = await auth.serverLoggedIn().catch(() => false);

  if (!loggedIn) {
    return true;
  }

  if (await auth.isEmailVerified()) {
    return true;
  }

  return router.createUrlTree(['/auth/verify-email']);
};

/**
 * Routes an unverified account may still reach.
 *
 * Everything under /auth/ - the verification page itself, and sign out, which
 * is the only way back for somebody who mistyped their address at signup.
 *
 * The Google signup pages as well, and those are the ones easy to miss: they
 * sit at the top level rather than under /auth/, and a Google account is
 * already signed in by the time it reaches them. Guarding them would take
 * somebody straight from Google to the verification page without ever asking
 * whether they are an agency or a private seller - and that answer is only
 * asked once.
 */
function isExempt(url: string): boolean {
  const path = url.split('?')[0].split('#')[0];

  return path.startsWith('/auth/')
    || path.startsWith('/auth-signup')
    || path.startsWith('/auth-social-set-password')
    || path.startsWith('/auth-login')
    || path.startsWith('/auth-password-recovery')
    || path.startsWith('/auth-enter-resetcode')
    || path.startsWith('/auth-re-password');
}
