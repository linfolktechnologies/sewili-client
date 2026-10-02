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
import { environment } from '../../../environments/environment';
import {
  ApiError,
  apiBodyMessage,
  isServerUnreachable,
  technicalDetail,
  toApiError,
  userFacingMessage
} from '../errors/api-error';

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

/**
 * How long one outage speaks for the ones beside it.
 *
 * Longer than the forbidden window, because an unreachable server refuses
 * *everything*: a page that opens with eight requests behind it produced eight
 * identical toasts stacked down the screen, which reads as eight separate
 * faults when it is one. The cause is the same for all of them, so it is said
 * once and then left alone long enough for a retry to be the next thing that
 * speaks.
 */
const OUTAGE_QUIET_MS = 10000;

let lastOutageAt = 0;

function recentlyToldAboutOutage(): boolean {
  const now = Date.now();
  const recent = now - lastOutageAt < OUTAGE_QUIET_MS;
  lastOutageAt = now;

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

      // The request never reached a server: refused, DNS, timeout, CORS, or
      // the browser is offline. Angular reports all of them as status 0.
      //
      // Handled first and on its own, ahead of everything that reads a status
      // or a body, because there is neither. It used to fall through to the
      // default branch, which warned that "something unexpected happened" and
      // then rethrew Angular's own message - the one naming the host and port
      // of the service that did not answer. That string is what ended up in
      // toasts and inline errors across the site, because seventy-five callers
      // display err.message.
      //
      // Never a redirect and never a sign-out: the session is almost certainly
      // fine, and signing somebody out because their train went into a tunnel
      // loses whatever they were filling in.
      if (isServerUnreachable(error)) {
        const message = userFacingMessage(error);

        // Background lookups fail silently. Their callers already cope with an
        // empty answer, and a toast about a search that refreshes itself is
        // noise the person cannot act on.
        if (!skipsAuthRedirect && !recentlyToldAboutOutage()) {
          toastr.error(message);
        }

        if (!environment.production) {
          console.warn('[api] unreachable:', technicalDetail(error));
        }

        return throwError(() => new ApiError(message, 0));
      }

      if (error.status === 401) {
        if (isRefreshRequest || wasRefreshRetried) {
          return handleUnauthorized(router);
        }

        // Login 401s, unauthenticated requests and optional lookups bubble up
        // without refresh - and without ending the session.
        if (isLoginRequest || !isUserLoggedIn || skipsAuthRedirect) {
          const message = getApiErrorMessage(error) || 'Unauthorized';
          return throwError(() => new ApiError(message, 401, error.error));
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
                ? throwError(() => new ApiError('Please sign in and try again.', 401))
                : handleUnauthorized(router);
            }

            // No token to send (cookie-only sessions) means no header at all,
            // rather than "Bearer " with nothing after it.
            const token = session.currentToken();
            const retryRequest = request.clone({
              withCredentials: true,
              setHeaders: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                'x-refresh-retry': '1',
              },
            });

            return next(retryRequest);
          }),
          catchError(() => skipsAuthRedirect
            ? throwError(() => new ApiError('Please sign in and try again.', 401))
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

      // A fault on our side.
      //
      // Separated from the message handling below because the body cannot be
      // trusted here: ExceptionHandlingMiddleware answers an unhandled
      // exception with ex.Message, so a 500 arrives carrying a .NET exception
      // string. "Object reference not set to an instance of an object" is not
      // a sentence for a visitor, and it describes the code to anybody looking
      // for a way in. Kept in development, where somebody is fixing it.
      if (error.status >= 500) {
        const message = userFacingMessage(error);

        if (!skipsAuthRedirect && !recentlyToldAboutOutage()) {
          toastr.error(message);
        }

        if (!environment.production) {
          console.warn('[api] server fault:', technicalDetail(error), apiBodyMessage(error));
        }

        return throwError(() => new ApiError(message, error.status));
      }

      // Below 500 the body is ours: written for the person reading it, by us.
      const apiErrorMessage = getApiErrorMessage(error);
      if (apiErrorMessage) {
        toastr.error(apiErrorMessage);
        return throwError(() => new ApiError(apiErrorMessage, error.status, error.error));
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
            return throwError(() => new ApiError(
              modelStateErrors.join('\n'), error.status, error.error));
          } else if (typeof error.error === 'string') {
            toastr.error(error.error);
            return throwError(() => new ApiError(error.error, error.status, error.error));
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

      // Never error.message.
      //
      // Angular builds it as "Http failure response for <url>: <status>
      // <text>", so rethrowing it hands every caller that displays err.message
      // a string containing the address of an internal service. This is the
      // last line of the interceptor and therefore the last chance to keep
      // that off the screen.
      return throwError(() => toApiError(error));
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
  return throwError(() => new ApiError('Please sign in and try again.', 401));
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
