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

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      console.error('Intercepted error:', error);

      if (error.status === 401) {
        if (isRefreshRequest || wasRefreshRetried) {
          return handleUnauthorized(router);
        }

        return rawHttp
          .post<any>(refreshEndpoint, {}, { withCredentials: true })
          .pipe(
            switchMap((refreshResponse) => {
              const refreshedAccessToken = String(
                refreshResponse?.accessToken || ''
              ).trim();

              if (refreshedAccessToken === '') {
                return handleUnauthorized(router);
              }

              const retryRequest = request.clone({
                withCredentials: true,
                setHeaders: {
                  Authorization: `Bearer ${refreshedAccessToken}`,
                  'x-refresh-retry': '1',
                },
              });

              localStorage.setItem('token', refreshedAccessToken);
              sessionStorage.setItem('token', refreshedAccessToken);

              return next(retryRequest);
            }),
            catchError(() => handleUnauthorized(router))
          );
      }

      if (error.error?.ResponseBody?.Content) {
        toastr.error(error.error.ResponseBody.Content);
        return throwError(() => new Error(error.error.ResponseBody.Content));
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

function handleUnauthorized(router: Router) {
  localStorage.removeItem('isLoggedIn');
  localStorage.removeItem('Availability');
  localStorage.removeItem('token');
  sessionStorage.removeItem('isLoggedIn');
  sessionStorage.removeItem('Availability');
  sessionStorage.removeItem('token');
  router.navigateByUrl('/unauthorized');
  return throwError(() => new Error('Unauthorized'));
}
