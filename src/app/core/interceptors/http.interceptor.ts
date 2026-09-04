import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { SessionRefreshService } from '../auth/session-refresh.service';
import { environment } from '../../../environments/environment';

/**
 * Every host this app is allowed to send its session to.
 *
 * Derived from the configured API URLs rather than hardcoded, so a new service
 * is covered by adding it to the environment as usual. A relative URL is ours
 * by definition.
 */
const apiOrigins = new Set(
  Object.values(environment as Record<string, unknown>)
    .filter((value): value is string => typeof value === 'string' && /^https?:\/\//.test(value))
    .map((value) => {
      try {
        return new URL(value).origin;
      } catch {
        return '';
      }
    })
    .filter(Boolean)
);

function isOurApi(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) {
    return true;
  }

  try {
    return apiOrigins.has(new URL(url).origin);
  } catch {
    return false;
  }
}

/**
 * Puts the session on every call to our own services.
 *
 * withCredentials carries the HttpOnly cookies, and X-User-Roles carries the
 * encrypted role blob the APIs decrypt as their first choice of role source.
 * The blob is rewritten on every refresh, so a role granted or revoked since
 * sign in reaches the services on the next request rather than waiting for the
 * person to sign in again.
 *
 * The header goes only to our own hosts. It is a credential, and a custom
 * header also turns a plain GET into a preflighted one - neither of which
 * belongs on a request to somebody else's server.
 */
export const httpAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionRefreshService);
  const encryptedRoles = isOurApi(req.url) ? session.storedEncryptedRoles() : '';

  const modifiedReq = req.clone({
    withCredentials: true, // Ensures HttpOnly cookies are sent
    setHeaders: encryptedRoles ? { 'X-User-Roles': encryptedRoles } : {}
  });

  return next(modifiedReq);
};
