import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map, of, switchMap } from 'rxjs';
import { AgentAccessService } from '../user-profile/agent-dashboard/agent-access.service';

/**
 * Keeps the agency-wide pages to the people who administer the agency.
 *
 * An approver's business is the queue of adverts waiting on a decision. The
 * other sections read across the whole agency - its people, its billing, its
 * profile, its figures - and every call behind them is refused by the API for
 * anyone but an administrator. Without this, a guessed or bookmarked URL still
 * rendered the page and filled it with 403s, which reads as a broken console
 * rather than a page that was never theirs.
 *
 * Not a substitute for the API's own checks, and not treated as one: this only
 * decides which page to draw. Anything that skipped it would still be refused
 * at the endpoint.
 */
export const tenantAdminGuard: CanActivateFn = () => {
  const access = inject(AgentAccessService);
  const router = inject(Router);

  // The shell loads this on init, but a direct URL arrives before that has
  // happened - so it is fetched here rather than assumed. Without it the first
  // navigation of a session decides on a null status and sends an
  // administrator to the wrong page.
  const known = access.status();
  const status$ = known ? of(known) : access.refresh();

  return status$.pipe(
    switchMap((status) => of(status)),
    map((status) =>
      status?.isTenantAdmin === true ? true : router.parseUrl('/agent/adverts'))
  );
};
