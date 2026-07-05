import { Injectable } from "@angular/core";
import {
  HttpInterceptor,
  HttpEvent,
  HttpHandler,
  HttpRequest,
} from "@angular/common/http";
import { Observable } from "rxjs";

@Injectable({
  providedIn: "root",
})
export class TokenInterceptor implements HttpInterceptor {
  constructor() {}

  intercept(
    req: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    const accessToken = this.getAccessToken();
    const tokenizedReq = accessToken
      ? req.clone({
          withCredentials: true,
          setHeaders: {
            Authorization: `Bearer ${accessToken}`,
          },
        })
      : req.clone({
          withCredentials: true,
        });

    // Pass on the cloned request instead of the original request
    return next.handle(tokenizedReq);
  }

  private getAccessToken(): string {
    const fromLocalStorage = this.readStorage('localStorage');
    if (fromLocalStorage) {
      return fromLocalStorage;
    }

    return this.readStorage('sessionStorage');
  }

  private readStorage(storageName: 'localStorage' | 'sessionStorage'): string {
    if (typeof window === 'undefined') {
      return '';
    }

    const storage = storageName === 'localStorage' ? window.localStorage : window.sessionStorage;
    const raw = String(storage.getItem('token') || '').trim();
    if (!raw) {
      return '';
    }

    return raw.replace(/^Bearer\s+/i, '').trim();
  }
}