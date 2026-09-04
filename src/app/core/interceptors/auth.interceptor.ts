import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError } from 'rxjs';

/**
 * Not registered anywhere - app.config wires httpAuthInterceptor,
 * languageInterceptor and errorInterceptor, and errorInterceptor is what
 * actually handles a 401 (refresh, retry, and only then give up).
 *
 * Left in place rather than deleted, but corrected: if it is ever wired up it
 * must not send people to a route that does not exist.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);

  const modifiedReq = req.clone({ withCredentials: true });

  return next(modifiedReq).pipe(
    catchError((error) => {
      if (error.status === 401) {
        // /auth/login is the sign in page. This said '/login', which is not
        // a route this app has ever had, so the navigation silently failed and
        // the person was left on a page that had just been refused.
        router.navigate(['/auth/login']);
      }
      throw error;
    })
  );
};
