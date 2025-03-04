import { HttpInterceptorFn } from '@angular/common/http';

export const httpAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const modifiedReq = req.clone({
    withCredentials: true, // Ensures HttpOnly cookies are sent
  });

  return next(modifiedReq);
};
