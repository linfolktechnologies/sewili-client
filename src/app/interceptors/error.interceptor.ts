import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpHeaders,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, throwError } from 'rxjs';
import { catchError, retry } from 'rxjs/operators';
import { environment } from '../environments/environment.docker';

@Injectable()
export class ErrorInterceptor implements HttpInterceptor {
  constructor(private router: Router) {}

  intercept(
    request: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    const token = localStorage.getItem('token');
    const tokenPrefix = 'Bearer';
    const apiUrl = environment.baseUrl;
    const reqUrl = request.url.trim();
    const url = reqUrl[0] === '/' ? apiUrl + reqUrl : reqUrl;
    const headerObj: any = { Accept: 'application/json' };

    if (token) {
      headerObj.Authorization = tokenPrefix + ' ' + token;
    }

    if (request.headers.get('isFile')) {
      headerObj['Content-Type'] = 'multipart/form-data';
    }

    return next
      .handle(
        request.clone({
          url,
          headers: new HttpHeaders(headerObj),
        })
      )
      .pipe(
        retry(1),
        catchError((error: HttpErrorResponse) => {
          if (error) {
            if (error && error.error) {
              if (error.error.errorMessage) {
                return throwError(error.error.errorMessage);
              }
            }
            //  else {
            //     localStorage.removeItem("token");
            //     localStorage.clear();
            //     this.router.navigateByUrl('/home');
            // }

            switch (error.status) {
              case 400:
                if (error.error.errors) {
                  const modelStateErrors = [];
                  for (const key in error.error.errors) {
                    if (error.error.errors[key]) {
                      modelStateErrors.push(error.error.errors[key]);
                    }
                  }
                  throw modelStateErrors.flat();
                }
                break;
              case 401:
                //this.toastr.error("You are not authorized!");
                this.router.navigateByUrl('/home');
                break;
              case 403:
                //this.toastr.error("Forbidden action!");
                break;
              case 404:
                this.router.navigateByUrl('/notFound');
                break;
              case 500:
                if (error.error) {
                  //this.toastr.error("Something went wrong! ");
                }
                break;
              default:
                // this.toastr.warning(
                //   "Something unexpected happended! Please contact the system administrator!"
                // );
                break;
            }
          }
          return throwError(error);
        })
      );
  }
}
