import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { map } from 'rxjs/operators';
import { PermissionsService } from '../services/permissions.service';

/**
 * Refuses a route the caller's plan does not reach, and says why.
 *
 * The policy name comes from the route's own data, so a route declares what it
 * needs rather than this file keeping a list of every gated address.
 *
 * Somebody turned away is sent to the plans page carrying where they were
 * going, not to the home page. The paywall is asking them to buy something for
 * a reason, and dropping them at the front door loses the reason and the
 * destination in one move.
 *
 * This is tidiness, not security. The endpoints behind the page authorize
 * themselves; a guard that hides a route only stops somebody who was going to
 * be refused anyway from watching it happen.
 */
export const policyGuard: CanActivateFn = (route, state) => {
  const permissions = inject(PermissionsService);
  const router = inject(Router);
  const toast = inject(ToastrService);

  const policy = route.data?.['policy'] as string | undefined;

  if (!policy) {
    return true;
  }

  return permissions.check(policy).pipe(
    map((allowed) => {
      if (allowed) {
        return true;
      }

      const message = (route.data?.['policyMessage'] as string | undefined)
        ?? 'This needs a Standard account or above.';

      toast.info(message);

      return router.createUrlTree(['/plans'], {
        queryParams: {
          returnUrl: state.url,

          // Why they are here. Without it the plans page is a price list
          // somebody appears to have wandered onto; with it, it is the answer
          // to the thing they just tried to do.
          reason: route.data?.['policyReason'] ?? null
        }
      });
    })
  );
};
