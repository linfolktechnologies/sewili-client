import { HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/**
 * What a person is allowed to be told when a request fails.
 *
 * One place, because there are seventy-five call sites reading `err.message`
 * and putting it on the screen. Patching each one would be seventy-five
 * chances to miss one, and the one missed is the one that shows a visitor
 * "Http failure response for https://api.sewili.com/advert-api/...: 0 Unknown
 * Error". So the boundary is sanitised instead - the error interceptor rethrows
 * an Error whose message is already safe - and every one of those call sites
 * becomes correct without being touched.
 *
 * Two things are deliberately never shown in production:
 *
 *   - **Angular's own message.** It names the host, the port and the path. On a
 *     refused connection that is the internal address of a service, printed in
 *     a red toast to whoever happened to be on the page.
 *
 *   - **The body of a 5xx.** This platform's ExceptionHandlingMiddleware returns
 *     `ex.Message` for anything it did not expect, so a server fault arrives as
 *     a .NET exception string. "Object reference not set to an instance of an
 *     object" is not a sentence anybody outside this repository should read,
 *     and it hints at the shape of the code to anybody looking for a way in.
 *
 * A 4xx body is different and is shown: those messages are written by us, for
 * the person reading them - "That username is taken", "Choose a date in the
 * future". Losing them would turn every validation failure into a shrug.
 *
 * In development everything is kept, with the technical detail appended. The
 * point is not to hide faults from the people fixing them.
 */

/** The friendly lines. Short, and each one says what to do next. */
const UNREACHABLE =
  'We cannot reach Sewili right now. Check your connection and try again in a moment.';

const SERVER_FAULT =
  'Something went wrong on our side. Please try again in a moment.';

const GENERIC = 'Something went wrong. Please try again.';

/**
 * The request never reached a server: refused, DNS failure, timeout, CORS, or
 * the browser being offline.
 *
 * Angular reports all of them as status 0, which is the only signal there is -
 * the browser deliberately withholds the detail from script. `navigator.onLine`
 * is checked only to choose the wording, never to decide: it reports the
 * network interface, not whether anything is answering, and a laptop on a
 * captive portal says it is online.
 */
export function isServerUnreachable(error: unknown): boolean {
  return error instanceof HttpErrorResponse
    ? error.status === 0
    : (error as { status?: number })?.status === 0;
}

/** A fault on our side rather than something the caller did wrong. */
export function isServerFault(error: unknown): boolean {
  const status = (error as { status?: number })?.status ?? 0;

  return status >= 500;
}

/**
 * The message from the API's own envelope, if it carried one.
 *
 * Every service on this platform answers in the same shape, so this is the
 * curated, human-written half of an error - as opposed to whatever the
 * framework generated.
 */
export function apiBodyMessage(error: unknown): string {
  const payload = (error as { error?: any })?.error ?? {};
  const body = payload?.ResponseBody ?? payload?.responseBody ?? {};

  const candidates = [
    body?.Content,
    body?.content,
    body?.Description,
    body?.description,
    payload?.Message,
    payload?.message
  ];

  for (const candidate of candidates) {
    const value = String(candidate ?? '').trim();

    // An object stringifies to "[object Object]", which is worse than nothing.
    if (value && value !== '[object Object]') {
      return value;
    }
  }

  return '';
}

/**
 * What to show the person.
 *
 * `fallback` is the caller's own wording for its own context - "That message
 * could not be sent" - and is preferred over the generic line whenever the
 * server gave nothing usable.
 */
export function userFacingMessage(error: unknown, fallback = ''): string {
  const safeFallback = String(fallback ?? '').trim();

  if (isServerUnreachable(error)) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

    return withDetail(
      offline ? 'You appear to be offline. Reconnect and try again.' : UNREACHABLE,
      error
    );
  }

  const status = (error as { status?: number })?.status ?? 0;
  const body = apiBodyMessage(error);

  if (status >= 500) {
    // The body here is an exception string, not a message for a reader. Shown
    // only where somebody is debugging.
    return environment.production
      ? (safeFallback || SERVER_FAULT)
      : withDetail(body || safeFallback || SERVER_FAULT, error);
  }

  if (body) {
    return body;
  }

  if (status === 404) {
    return safeFallback || 'That could not be found.';
  }

  if (status === 403) {
    return safeFallback || 'You do not have access to that.';
  }

  if (status === 401) {
    return safeFallback || 'Please sign in and try again.';
  }

  return withDetail(safeFallback || GENERIC, error);
}

/**
 * The same message with the technical detail behind it - in development only.
 *
 * Kept deliberately short. The console has the whole HttpErrorResponse; this
 * is only so a developer reading a toast does not have to go and find it.
 */
function withDetail(message: string, error: unknown): string {
  if (environment.production) {
    return message;
  }

  const detail = technicalDetail(error);

  return detail ? `${message} [dev: ${detail}]` : message;
}

/**
 * The bit worth logging. Never rendered in production - callers use this for
 * `console` output, which production builds should keep quiet anyway.
 */
export function technicalDetail(error: unknown): string {
  const status = (error as { status?: number })?.status;
  const url = (error as { url?: string })?.url;
  const message = (error as { message?: string })?.message;

  return [status ? `HTTP ${status}` : '', url, message]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' · ');
}

/**
 * What the interceptor rethrows.
 *
 * Three things a caller legitimately wants, and nothing it should not have:
 *
 *   - **`message`** is already safe to print. That is the whole point: seventy-
 *     five call sites put it on the screen, and none of them has to know that.
 *   - **`status`** survives. It did not before - every branch of the
 *     interceptor rethrew a plain Error - so `err?.status === 403` in a caller
 *     silently never matched and the page fell to its default wording. Four
 *     places in this app were written expecting it to work.
 *   - **`error`** is the original response body, and only below 500. Named to
 *     match HttpErrorResponse so the thirty-one callers reading
 *     `err.error.responseBody.description` keep working without being touched.
 *     Withheld for 5xx and for an unreachable server, because there the body is
 *     a .NET exception string rather than anything written for a reader - and a
 *     caller reading it directly would put it back on the screen, which is the
 *     thing being prevented.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly error?: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;

    // Below 500 only. See the note above.
    if (status > 0 && status < 500) {
      this.error = body;
    }
  }
}

/** The interceptor's rethrow, in one place so every branch is consistent. */
export function toApiError(error: unknown, fallback = ''): ApiError {
  const status = (error as { status?: number })?.status ?? 0;

  return new ApiError(
    userFacingMessage(error, fallback),
    status,
    (error as { error?: unknown })?.error
  );
}
