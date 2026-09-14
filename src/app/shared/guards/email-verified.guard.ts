import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthLoginService } from '../../features/auth/auth.service';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';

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
 *
 * It must never hold the page up. This guard sits on every top-level route, so
 * anything it waits for, the first screen waits for. It used to ask auth-api
 * "is anybody signed in?" before every page - including for a visitor with no
 * session at all - with no time limit, which was most of the white screen on a
 * first visit, and all of it whenever auth-api was slow or down. Now a visitor
 * is let straight through and a signed-in account waits at most
 * VERIFICATION_WAIT_MS; either way the check still finishes, behind the page,
 * and redirects if it has to.
 */
export const emailVerifiedGuard: CanActivateFn = async (_route, state): Promise<boolean | UrlTree> => {
  const auth = inject(AuthLoginService);
  const router = inject(Router);
  const session = inject(SessionRefreshService);

  if (isExempt(state.url)) {
    return true;
  }

  // Nothing in this browser says anybody is signed in: a visitor, most likely.
  // Asked in the background rather than not at all, because a session held
  // only in cookies - another tab signed in without "remember me" - leaves no
  // trace here, and that account should still meet the verification page.
  if (!session.looksSignedIn()) {
    void checkInBackground(auth, router);
    return true;
  }

  const verdict = await Promise.race([
    verifiedOrRedirect(auth, router),
    new Promise<'too-slow'>((resolve) => setTimeout(() => resolve('too-slow'), VERIFICATION_WAIT_MS))
  ]);

  if (verdict === 'too-slow') {
    void checkInBackground(auth, router);
    return true;
  }

  return verdict;
};

/**
 * The longest a signed-in visitor's page waits on the verification check.
 * Usually it answers from what this tab already knows and costs nothing.
 */
const VERIFICATION_WAIT_MS = 1500;

/** The check itself, unchanged: signed in and unverified goes to verify-email. */
async function verifiedOrRedirect(auth: AuthLoginService, router: Router): Promise<boolean | UrlTree> {
  const loggedIn = await auth.serverLoggedIn().catch(() => false);

  if (!loggedIn) {
    return true;
  }

  if (await auth.isEmailVerified()) {
    return true;
  }

  return router.createUrlTree(['/auth/verify-email']);
}

/**
 * Finishes the check after the page has drawn, and redirects only if it
 * turns out to be an unverified account - and only if they are not already
 * somewhere exempt by the time the answer arrives.
 */
async function checkInBackground(auth: AuthLoginService, router: Router): Promise<void> {
  const verdict = await verifiedOrRedirect(auth, router).catch(() => true);

  if (verdict instanceof UrlTree && !isExempt(router.url)) {
    router.navigateByUrl(verdict);
  }
}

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
