import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { I18nService } from './i18n.service';

/**
 * Tells the API which language to answer in.
 *
 * Accept-Language rather than a query parameter: it is the header the whole web
 * already uses for this, it survives redirects, and it keeps the URL of a
 * resource the same in every language - which matters because a URL that
 * carries the language would fragment every cache and CDN entry five ways.
 *
 * Skipped for anything that is not one of our APIs, so a request for a static
 * asset or a third party is left exactly as it was.
 */
export const languageInterceptor: HttpInterceptorFn = (request, next) => {
  const isOurApi = request.url.includes('-api/');

  if (!isOurApi || request.headers.has('Accept-Language')) {
    return next(request);
  }

  const i18n = inject(I18nService);

  return next(
    request.clone({
      setHeaders: { 'Accept-Language': i18n.current() }
    })
  );
};
