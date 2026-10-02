import { Injectable, inject } from "@angular/core";
import {
  HttpInterceptor,
  HttpEvent,
  HttpHandler,
  HttpRequest,
} from "@angular/common/http";
import { Observable } from "rxjs";
import { SessionRefreshService } from "../../core/auth/session-refresh.service";

@Injectable({
  providedIn: "root",
})
export class TokenInterceptor implements HttpInterceptor {
  private readonly session = inject(SessionRefreshService);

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

  /**
   * The stored token, but only if it is the signed-in person's.
   *
   * Read through the session service rather than straight from storage: the
   * APIs answer as the bearer token whenever it and the cookie disagree, so a
   * token left from a previous sign-in would make this page act as them.
   */
  private getAccessToken(): string {
    return this.session.currentToken();
  }
}