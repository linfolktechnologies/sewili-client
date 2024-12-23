import { Injectable } from '@angular/core';
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
  HttpEvent,
} from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root', // Automatically provided in standalone mode
})
export class HttpAuthInterceptor implements HttpInterceptor {
  intercept(
    req: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    // Clone the request to include credentials
    const modifiedReq = req.clone({
      withCredentials: true, // Ensures HttpOnly cookies are sent with the request
    });

    // Pass the modified request to the next handler
    return next.handle(modifiedReq);
  }
}
