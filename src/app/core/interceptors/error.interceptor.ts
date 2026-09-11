import { inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpHandlerFn,
  HttpRequest,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { catchError } from 'rxjs/operators';
import { switchMap, throwError } from 'rxjs';
import { SessionRefreshService } from '../auth/session-refresh.service';
import { UpgradePromptService } from '../../shared/services/upgrade-prompt.service';

/**
 * How long one refusal speaks for the ones beside it.
 *
 * Long enough to cover a page load's worth of parallel requests, short enough
 * that a later refusal after the user has done something else still gets said.
 */
const FORBIDDEN_QUIET_MS = 4000;

let lastForbiddenAt = 0;

function recentlyToldAboutForbidden(): boolean {
  const now = Date.now();
  const recent = now - lastForbiddenAt < FORBIDDEN_QUIET_MS;
  lastForbiddenAt = now;

  return recent;
}

export function errorInterceptor(
  request: HttpRequest<unknown>,
  next: HttpHandlerFn
) {
  const router = inject(Router);
  const toastr = inject(ToastrService);
  const session = inject(SessionRefreshService);
  const upgrades = inject(UpgradePromptService);

  const isRefreshRequest = request.url.includes('/refresh');
  const wasRefreshRetried = request.headers.has('x-refresh-retry');
  const isLoginRequest = /loginkc|sociallogin/i.test(request.url);

  // Calls that must never cost somebody their session.
  //
  // The 401 path below refreshes the token and, if the retry is refused too,
  // concludes the session is dead: it clears every auth key and redirects to
  // /unauthorized. That is right for a request the person is waiting on, and
  // badly wrong for a background lookup - a single misconfigured service, or
  // one endpoint this account simply cannot reach, then signs them out of the
  // whole site while they are in the middle of filling in a form.
  //
  // Marked requests fail quietly instead and let their caller decide.
  const skipsAuthRedirect = request.headers.get('x-optional-auth') === '1';

  // NOTE: errorInterceptor runs before TokenInterceptor, so the Authorization
  // header has NOT been added yet at this point. Check storage instead.
  const isUserLoggedIn =
    localStorage.getItem('isLoggedIn') === 'true' ||
    sessionStorage.getItem('isLoggedIn') === 'true' ||
    !!(localStorage.getItem('token') || sessionStorage.getItem('token'));

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      // 304 is a successful answer meaning "you already have this", but
      // HttpClient reports every non-2xx as an error. Treated as one it lands
      // in the default branch below and warns the user that something
      // unexpected happened, on a response that is entirely expected.
      if (error.status === 304) {
        return throwError(() => error);
      }

      if (error.status === 401) {
        if (isRefreshRequest || wasRefreshRetried) {
          return handleUnauthorized(router);
        }

        // Login 401s, unauthenticated requests and optional lookups bubble up
        // without refresh - and without ending the session.
        if (isLoginRequest || !isUserLoggedIn || skipsAuthRedirect) {
          const message = getApiErrorMessage(error) || 'Unauthorized';
          return throwError(() => new Error(message));
        }

        // One refresh for however many requests were refused at once.
        //
        // This used to POST /refresh from here, so six parallel 401s started
        // six exchanges. Each one rotates the refresh token and the API stores
        // the newest, so the first to land invalidated the token the other five
        // were still spending: five refusals, read as a dead session, and the
        // user signed out at the exact moment their session was renewed. The
        // service shares a single in-flight exchange between all of them.
        return session.refresh().pipe(
          switchMap((renewed) => {
            if (!renewed) {
              return skipsAuthRedirect
                ? throwError(() => new Error('Unauthorized'))
                : handleUnauthorized(router);
            }

            const retryRequest = request.clone({
              withCredentials: true,
              setHeaders: {
                Authorization: `Bearer ${session.currentToken()}`,
                'x-refresh-retry': '1',
              },
            });

            return next(retryRequest);
          }),
          catchError(() => skipsAuthRedirect
            ? throwError(() => new Error('Unauthorized'))
            : handleUnauthorized(router))
        );
      }

      // Not an error: a price.
      //
      // Ahead of the generic message handling on purpose. The body carries the
      // feature that was missing and the plan that carries it, and running it
      // through getApiErrorMessage would reduce all of that to a red toast
      // saying something went wrong - when nothing did.
      if (error.status === 402) {
        const refusal = UpgradePromptService.parse(error.error);

        if (refusal) {
          upgrades.require(refusal);
          return throwError(() => error);
        }
      }

      const apiErrorMessage = getApiErrorMessage(error);
      if (apiErrorMessage) {
        toastr.error(apiErrorMessage);
        return throwError(() => new Error(apiErrorMessage));
      }

      switch (error.status) {
        case 400:
          if (error.error?.errors) {
            const modelStateErrors: string[] = [];
            for (const key in error.error.errors) {
              if (error.error.errors[key]) {
                modelStateErrors.push(...error.error.errors[key]);
              }
            }
            return throwError(() => new Error(modelStateErrors.join('\n')));
          } else if (typeof error.error === 'string') {
            toastr.error(error.error);
            return throwError(() => new Error(error.error));
          }
          break;

        case 403:
          // One message, however many calls were refused.
          //
          // A page that opens with six requests behind it produced six
          // identical toasts stacked down the screen, which reads as six
          // separate faults and buries anything else worth seeing. The cause is
          // the same for all of them, so it is said once.
          if (!recentlyToldAboutForbidden()) {
            toastr.error(
              'You do not have access to that. If your permissions have just changed, sign in again.');
          }
          break;

        case 404:
          if (request.headers.get('x-skip-404-redirect') !== '1') {
            router.navigateByUrl('/404');
          }
          break;

        default:
          toastr.warning('Something unexpected happened!');
          break;
      }

      const fallbackMessage = error?.message || 'An unknown error occurred!';
      return throwError(() => new Error(fallbackMessage));
    })
  );
}

const AUTH_STORAGE_KEYS = [
  'isLoggedIn', 'token', 'Availability', 'userRolesEnc', 'authUser',
  'userName', 'userCode', 'documentId', 'userImage',
  'firstName', 'lastName', 'fullName', 'email', 'phone',
  'rentalApplications', 'isFirstTimeLogin', 'auth_state_changed_at',
];

function handleUnauthorized(router: Router) {
  AUTH_STORAGE_KEYS.forEach(key => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
  router.navigateByUrl('/unauthorized');
  return throwError(() => new Error('Unauthorized'));
}

function getApiErrorMessage(error: HttpErrorResponse): string {
  const payload = error?.error || {};
  const responseBody = payload?.ResponseBody || payload?.responseBody || {};

  const messageCandidates = [
    responseBody?.Content,
    responseBody?.content,
    responseBody?.Description,
    responseBody?.description,
    payload?.message,
  ];

  for (const candidate of messageCandidates) {
    const value = String(candidate || '').trim();
    if (value) {
      return value;
    }
  }

  return '';
}
