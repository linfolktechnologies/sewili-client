import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SessionRefreshService } from '../../core/auth/session-refresh.service';
import { AccountService } from '../../features/account/account.service';

/**
 * Keeps a deactivated account on the deactivated screen.
 *
 * A deactivated person can still sign in - that is how they reactivate, cancel
 * a scheduled deletion or download their data - but the rest of the signed-in
 * site is not theirs to use while their listings are hidden from everybody
 * else. The server refuses what matters regardless; this is so the person sees
 * one clear screen with the way back on it, rather than a site that half works.
 *
 * Built the same way as emailVerifiedGuard, and for the same reason: it sits on
 * every top-level route, so whatever it waits for, the first screen waits for.
 *
 *  - A visitor with nothing in this browser saying they are signed in is let
 *    straight through, with no call at all.
 *  - A tab that already knows the answer - from the sign-in response, or an
 *    earlier check - answers at once.
 *  - Otherwise the status is asked for, with x-optional-auth so a 401 never
 *    signs anybody out, and the page waits at most ACCOUNT_WAIT_MS. Past that
 *    the page draws and the check finishes behind it, redirecting if it must.
 *
 * Any failure lets the person through. Locking every signed-in user out of the
 * site because one status call failed would be an outage of our own making.
 */
export const accountActiveGuard: CanActivateFn = async (_route, state): Promise<boolean | UrlTree> => {
  const account = inject(AccountService);
  const session = inject(SessionRefreshService);
  const router = inject(Router);

  if (isAccountExempt(state.url) || !session.looksSignedIn()) {
    return true;
  }

  const known = account.known();

  if (known) {
    return account.isHeld(known.state) ? holdAt(router, account, state.url) : true;
  }

  if (!account.canAskForStatus()) {
    return true;
  }

  const verdict = await Promise.race([
    activeOrRedirect(account, router, state.url),
    new Promise<'too-slow'>((resolve) => setTimeout(() => resolve('too-slow'), ACCOUNT_WAIT_MS))
  ]);

  if (verdict === 'too-slow') {
    void checkInBackground(account, router, state.url);
    return true;
  }

  return verdict;
};

/** The longest a signed-in visitor's first page waits on the account check. */
const ACCOUNT_WAIT_MS = 1500;

async function activeOrRedirect(account: AccountService, router: Router, url: string): Promise<boolean | UrlTree> {
  const status = await firstValueFrom(account.status()).catch(() => null);

  return status && account.isHeld(status.state) ? holdAt(router, account, url) : true;
}

async function checkInBackground(account: AccountService, router: Router, url: string): Promise<void> {
  const verdict = await activeOrRedirect(account, router, url).catch(() => true);

  // Only if they have not since moved somewhere exempt - signing out, say.
  if (verdict instanceof UrlTree && !isAccountExempt(router.url)) {
    router.navigateByUrl(verdict);
  }
}

function holdAt(router: Router, account: AccountService, url: string): UrlTree {
  account.holdReturnUrl(url);
  return router.createUrlTree(['/account/deactivated']);
}

/**
 * Where a deactivated account may still go.
 *
 * The deactivated screen itself, and everything under /auth/ - signing out
 * above all. The privacy policy and terms, because somebody deciding whether
 * to delete their account is entitled to read what happens to their data. And
 * support, so there is a person to ask.
 *
 * The signup and password pages at the top level as well, for the same reason
 * emailVerifiedGuard exempts them: they are part of getting signed in or out.
 */
export function isAccountExempt(url: string): boolean {
  const path = url.split('?')[0].split('#')[0];

  return path.startsWith('/account/')
    || path.startsWith('/auth/')
    || path.startsWith('/auth-')
    || path === '/privacy'
    || path === '/terms'
    || path === '/contact'
    || path === '/support'
    || path.startsWith('/support/');
}
