import { inject } from '@angular/core';
import {
  HttpBackend,
  HttpClient,
  HttpErrorResponse,
  HttpHandlerFn,
  HttpRequest,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { catchError } from 'rxjs/operators';
import { switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

export function errorInterceptor(
  request: HttpRequest<unknown>,
  next: HttpHandlerFn
) {
  const router = inject(Router);
  const toastr = inject(ToastrService);
  const httpBackend = inject(HttpBackend);
  const rawHttp = new HttpClient(httpBackend);

  const refreshEndpoint = `${environment.authUrl}auth/refresh`;
  const isRefreshRequest = request.url.includes('/refresh');
  const wasRefreshRetried = request.headers.has('x-refresh-retry');
  const isLoginRequest = /loginkc|sociallogin/i.test(request.url);

  // NOTE: errorInterceptor runs before TokenInterceptor, so the Authorization
  // header has NOT been added yet at this point. Check storage instead.
  const isUserLoggedIn =
    localStorage.getItem('isLoggedIn') === 'true' ||
    sessionStorage.getItem('isLoggedIn') === 'true' ||
    !!(localStorage.getItem('token') || sessionStorage.getItem('token'));

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        if (isRefreshRequest || wasRefreshRetried) {
          return handleUnauthorized(router);
        }

        // Login 401s and unauthenticated requests bubble up without refresh.
        if (isLoginRequest || !isUserLoggedIn) {
          const message = getApiErrorMessage(error) || 'Unauthorized';
          return throwError(() => new Error(message));
        }

        return rawHttp
          .post<any>(refreshEndpoint, {}, { withCredentials: true })
          .pipe(
            switchMap((refreshResponse) => {
              const refreshedAccessToken = String(
                refreshResponse?.accessToken || ''
              ).trim();

              if (!refreshedAccessToken) {
                return handleUnauthorized(router);
              }

              localStorage.setItem('token', refreshedAccessToken);
              sessionStorage.setItem('token', refreshedAccessToken);

              const retryRequest = request.clone({
                withCredentials: true,
                setHeaders: {
                  Authorization: `Bearer ${refreshedAccessToken}`,
                  'x-refresh-retry': '1',
                },
              });

              return next(retryRequest);
            }),
            catchError(() => handleUnauthorized(router))
          );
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
          toastr.error('Forbidden action - Need elevation');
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
  'isLoggedIn', 'token', 'Availability', 'authUser',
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
