import { inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpHandlerFn,
  HttpRequest,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { catchError } from 'rxjs/operators';
import { throwError } from 'rxjs';

export function errorInterceptor(
  request: HttpRequest<unknown>,
  next: HttpHandlerFn
) {
  const router = inject(Router);
  const toastr = inject(ToastrService);

  return next(request).pipe(
    catchError((error: HttpErrorResponse) => {
      console.error('Intercepted error:', error);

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

        case 401:
          toastr.error('You are not authorized!');
          router.navigateByUrl('/unauthorized');
          break;

        case 403:
          toastr.error('Forbidden action - Need elevation');
          break;

        case 404:
          router.navigateByUrl('/notFound');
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
